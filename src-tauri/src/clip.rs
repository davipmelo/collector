//! System clipboard (paste in, copy out) and downloading originals from links.

use anyhow::{Result, anyhow, bail};
use clipboard_rs::{Clipboard, ClipboardContext, common::RustImage};
use std::path::PathBuf;
use std::time::Duration;

fn ctx() -> Result<ClipboardContext> {
    ClipboardContext::new().map_err(|e| anyhow!("Clipboard unavailable: {e}"))
}

#[derive(Default, Debug)]
pub struct ClipContent {
    pub files: Vec<PathBuf>,
    pub image_urls: Vec<String>,
    pub png: Option<Vec<u8>>,
    pub text: Option<String>,
}

fn file_url_to_path(s: &str) -> PathBuf {
    if s.starts_with("file://") {
        if let Ok(u) = url::Url::parse(s) {
            if let Ok(p) = u.to_file_path() {
                return p;
            }
        }
    }
    PathBuf::from(s)
}

pub fn read() -> Result<ClipContent> {
    let c = ctx()?;
    let mut out = ClipContent::default();
    if let Ok(files) = c.get_files() {
        out.files = files
            .iter()
            .filter(|f| !f.trim().is_empty())
            .map(|f| file_url_to_path(f.trim()))
            .collect();
    }
    if let Ok(html) = c.get_html() {
        out.image_urls = extract_img_urls(&html);
    }
    for fmt in ["PNG", "public.png", "image/png"] {
        if let Ok(buf) = c.get_buffer(fmt) {
            if buf.starts_with(&[0x89, b'P', b'N', b'G']) {
                out.png = Some(buf);
                break;
            }
        }
    }
    if out.png.is_none() {
        if let Ok(img) = c.get_image() {
            if let Ok(png) = img.to_png() {
                out.png = Some(png.get_bytes().to_vec());
            }
        }
    }
    if let Ok(t) = c.get_text() {
        let t = t.trim().to_string();
        if !t.is_empty() {
            out.text = Some(t);
        }
    }
    Ok(out)
}

pub fn copy_image_png(png: &[u8]) -> Result<()> {
    let img = clipboard_rs::RustImageData::from_bytes(png).map_err(|e| anyhow!("{e}"))?;
    ctx()?.set_image(img).map_err(|e| anyhow!("{e}"))
}

pub fn copy_files(paths: Vec<String>) -> Result<()> {
    ctx()?.set_files(paths).map_err(|e| anyhow!("{e}"))
}

fn decode_entities(s: &str) -> String {
    s.replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&#x27;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
}

fn attr(tag: &str, name: &str) -> Option<String> {
    let lower = tag.to_ascii_lowercase(); // ASCII only: byte offsets must match `tag`
    let mut from = 0;
    while let Some(pos) = lower[from..].find(&format!("{name}=")) {
        let at = from + pos;
        let before = lower[..at].chars().last().unwrap_or(' ');
        from = at + name.len() + 1;
        if !before.is_whitespace() {
            continue;
        }
        let rest = &tag[from..];
        let quote = rest.chars().next()?;
        if quote == '"' || quote == '\'' {
            let end = rest[1..].find(quote)?;
            return Some(decode_entities(&rest[1..1 + end]));
        }
        let end = rest.find(|c: char| c.is_whitespace() || c == '>').unwrap_or(rest.len());
        return Some(decode_entities(&rest[..end]));
    }
    None
}

/// Image links from clipboard HTML, best quality first.
pub fn extract_img_urls(html: &str) -> Vec<String> {
    let base = html
        .lines()
        .find_map(|l| l.strip_prefix("SourceURL:"))
        .and_then(|u| url::Url::parse(u.trim()).ok());
    let resolve = |u: &str| -> Option<String> {
        let u = u.trim();
        if u.starts_with("http://") || u.starts_with("https://") || u.starts_with("data:") {
            Some(u.to_string())
        } else {
            base.as_ref().and_then(|b| b.join(u).ok()).map(|x| x.to_string())
        }
    };
    let lower = html.to_ascii_lowercase(); // ASCII only: byte offsets must match `html`
    let mut out = Vec::new();
    let mut from = 0;
    while let Some(pos) = lower[from..].find("<img") {
        let start = from + pos;
        let end = lower[start..].find('>').map(|e| start + e).unwrap_or(html.len());
        let tag = &html[start..end];
        if let Some(srcset) = attr(tag, "srcset") {
            let mut best: Option<(f32, String)> = None;
            for cand in srcset.split(", ") {
                let mut parts = cand.split_whitespace();
                let Some(u) = parts.next() else { continue };
                let score = parts
                    .next()
                    .and_then(|d| d.trim_end_matches(['w', 'x']).parse::<f32>().ok())
                    .unwrap_or(1.0);
                if best.as_ref().map(|b| score > b.0).unwrap_or(true) {
                    best = Some((score, u.to_string()));
                }
            }
            if let Some(u) = best.and_then(|b| resolve(&b.1)) {
                out.push(u);
            }
        }
        if let Some(src) = attr(tag, "src").and_then(|s| resolve(&s)) {
            if !out.contains(&src) {
                out.push(src);
            }
        }
        from = end;
    }
    out
}

/// Links to try for the best quality version of an image, best first.
pub fn candidates(url: &str) -> Vec<String> {
    let mut out = Vec::new();
    if let Ok(u) = url::Url::parse(url) {
        let host = u.host_str().unwrap_or("");
        if host == "i.pinimg.com" {
            let segs: Vec<&str> = u.path().trim_start_matches('/').split('/').collect();
            if segs.len() > 1 && segs[0] != "originals" {
                out.push(format!("https://i.pinimg.com/originals/{}", segs[1..].join("/")));
            }
        }
        if host == "pbs.twimg.com" {
            let mut v = u.clone();
            let pairs: Vec<(String, String)> = u
                .query_pairs()
                .filter(|(k, _)| k != "name")
                .map(|(k, v)| (k.to_string(), v.to_string()))
                .collect();
            v.query_pairs_mut().clear().extend_pairs(pairs).append_pair("name", "orig");
            out.push(v.to_string());
        }
    }
    out.push(url.to_string());
    out
}

pub fn decode_data_url(u: &str) -> Option<Vec<u8>> {
    use base64::Engine;
    let (meta, data) = u.strip_prefix("data:")?.split_once(',')?;
    if meta.ends_with(";base64") {
        base64::engine::general_purpose::STANDARD.decode(data.trim()).ok()
    } else {
        None
    }
}

/// Download a file and make sure it is an image or a video.
/// A downloaded file: bytes, a name taken from the link, and the server's Last-Modified time.
pub fn download(url: &str) -> Result<(Vec<u8>, String, Option<i64>)> {
    let client = reqwest::blocking::Client::builder()
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36")
        .timeout(Duration::from_secs(180))
        .build()?;
    let resp = client
        .get(url)
        .header("Accept", "image/avif,image/webp,image/apng,image/*,video/*,*/*;q=0.8")
        .send()?;
    if !resp.status().is_success() {
        bail!("Download failed ({})", resp.status());
    }
    let modified = resp
        .headers()
        .get(reqwest::header::LAST_MODIFIED)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| chrono::DateTime::parse_from_rfc2822(v).ok())
        .map(|d| d.timestamp_millis());
    let bytes = resp.bytes()?.to_vec();
    if crate::media::sniff(&bytes).is_none() {
        bail!("The link is not an image or video");
    }
    let name = url::Url::parse(url)
        .ok()
        .and_then(|u| u.path_segments().and_then(|s| s.filter(|x| !x.is_empty()).last().map(|s| s.to_string())))
        .map(|s| {
            let s = urlencoding_decode(&s);
            s.rsplit_once('.').map(|(a, _)| a.to_string()).unwrap_or(s)
        })
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Download".into());
    Ok((bytes, name, modified))
}

/// The video id in a YouTube link (watch, youtu.be, shorts, embed, live), if it is one.
pub fn youtube_id(link: &str) -> Option<String> {
    let u = url::Url::parse(link.trim()).ok()?;
    let host = u.host_str()?.trim_start_matches("www.").trim_start_matches("m.").to_ascii_lowercase();
    let segs: Vec<&str> = u.path_segments().map(|s| s.filter(|x| !x.is_empty()).collect()).unwrap_or_default();
    let id = match host.as_str() {
        "youtu.be" => segs.first().map(|s| s.to_string()),
        "youtube.com" | "music.youtube.com" | "youtube-nocookie.com" => match segs.first().copied() {
            Some("watch") => u.query_pairs().find(|(k, _)| k == "v").map(|(_, v)| v.to_string()),
            Some("shorts" | "embed" | "live" | "v") => segs.get(1).map(|s| s.to_string()),
            _ => None,
        },
        _ => None,
    }?;
    let ok = id.len() == 11 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    ok.then_some(id)
}

pub struct YouTube {
    pub id: String,
    pub title: Option<String>,
    /// The largest thumbnail YouTube has for the video (a JPEG).
    pub thumb: Vec<u8>,
}

/// Title, channel and thumbnail of a YouTube video. The video itself is never downloaded.
pub fn youtube(id: &str) -> Result<YouTube> {
    let client = reqwest::blocking::Client::builder()
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36")
        .timeout(Duration::from_secs(30))
        .build()?;
    let watch = format!("https://www.youtube.com/watch?v={id}");
    // oEmbed: public, no key. It fails for private or removed videos; the thumbnail may still exist.
    let meta: Option<serde_json::Value> = client
        .get("https://www.youtube.com/oembed")
        .query(&[("url", watch.as_str()), ("format", "json")])
        .send()
        .ok()
        .filter(|r| r.status().is_success())
        .and_then(|r| r.text().ok())
        .and_then(|t| serde_json::from_str(&t).ok());
    let text = |k: &str| meta.as_ref().and_then(|m| m[k].as_str()).map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
    let mut thumb = None;
    // maxresdefault is missing for some videos; YouTube then answers 404 (or a 120 px placeholder).
    for name in ["maxresdefault", "sddefault", "hqdefault", "0"] {
        let Ok(r) = client.get(format!("https://i.ytimg.com/vi/{id}/{name}.jpg")).send() else { continue };
        if !r.status().is_success() {
            continue;
        }
        let Ok(bytes) = r.bytes() else { continue };
        if bytes.len() > 2000 && crate::media::sniff(&bytes).is_some() {
            thumb = Some(bytes.to_vec());
            break;
        }
    }
    let Some(thumb) = thumb else {
        bail!("Could not reach YouTube for this video. Check the link and your connection.")
    };
    Ok(YouTube { id: id.to_string(), title: text("title"), thumb })
}

fn urlencoding_decode(s: &str) -> String {
    url::form_urlencoded::parse(format!("x={s}").as_bytes())
        .next()
        .map(|(_, v)| v.to_string())
        .unwrap_or_else(|| s.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn youtube_links() {
        let id = Some("dQw4w9WgXcQ".to_string());
        assert_eq!(youtube_id("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s"), id);
        assert_eq!(youtube_id("https://youtu.be/dQw4w9WgXcQ?si=abc"), id);
        assert_eq!(youtube_id("https://m.youtube.com/watch?v=dQw4w9WgXcQ"), id);
        assert_eq!(youtube_id("https://www.youtube.com/shorts/dQw4w9WgXcQ"), id);
        assert_eq!(youtube_id("https://www.youtube.com/live/dQw4w9WgXcQ"), id);
        assert_eq!(youtube_id("https://www.youtube.com/embed/dQw4w9WgXcQ"), id);
        assert_eq!(youtube_id("https://www.youtube.com/@somechannel"), None);
        assert_eq!(youtube_id("https://example.com/watch?v=dQw4w9WgXcQ"), None);
        assert_eq!(youtube_id("not a link"), None);
    }

    #[test]
    #[ignore = "needs the internet"]
    fn youtube_fetch() {
        let yt = youtube("dQw4w9WgXcQ").unwrap();
        assert!(yt.title.is_some());
        assert!(yt.thumb.len() > 10_000);
        println!("title: {:?}, thumb {} bytes", yt.title, yt.thumb.len());
    }
}
