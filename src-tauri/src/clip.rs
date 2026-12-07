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
    if !s.contains('&') {
        return s.to_string();
    }
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(i) = rest.find('&') {
        out.push_str(&rest[..i]);
        rest = &rest[i..];
        let Some(end) = rest[..rest.len().min(12)].find(';') else {
            out.push('&');
            rest = &rest[1..];
            continue;
        };
        let ent = &rest[1..end];
        let ch = match ent {
            "amp" => Some('&'),
            "quot" => Some('"'),
            "apos" => Some('\''),
            "lt" => Some('<'),
            "gt" => Some('>'),
            "nbsp" => Some(' '),
            "ndash" => Some('–'),
            "mdash" => Some('—'),
            "hellip" => Some('…'),
            "laquo" => Some('«'),
            "raquo" => Some('»'),
            "rsquo" => Some('’'),
            "lsquo" => Some('‘'),
            "rdquo" => Some('”'),
            "ldquo" => Some('“'),
            _ => {
                let num = ent.strip_prefix("#x").or_else(|| ent.strip_prefix("#X")).and_then(|h| u32::from_str_radix(h, 16).ok());
                let num = num.or_else(|| ent.strip_prefix('#').and_then(|d| d.parse::<u32>().ok()));
                num.and_then(char::from_u32)
            }
        };
        match ch {
            Some(c) => {
                out.push(c);
                rest = &rest[end + 1..];
            }
            None => {
                out.push('&');
                rest = &rest[1..];
            }
        }
    }
    out.push_str(rest);
    out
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

fn client(timeout: u64) -> Result<reqwest::blocking::Client> {
    Ok(reqwest::blocking::Client::builder()
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36")
        .timeout(Duration::from_secs(timeout))
        .build()?)
}

/// What a link leads to: a file Collector keeps as it is (image, video, PDF), or a web page.
pub enum Fetched {
    File { data: Vec<u8>, name: String, modified: Option<i64> },
    /// The page's HTML (its start: the head is what matters) and its address after redirects.
    Page { html: String, url: String },
}

/// Open a link and tell whether it is a file to keep or a page to save as a link.
pub fn fetch(url: &str) -> Result<Fetched> {
    use std::io::Read;
    let resp = client(60)?
        .get(url)
        .header("Accept", "text/html,application/xhtml+xml,image/*,video/*,application/pdf,*/*;q=0.8")
        .header("Accept-Language", "en,pt;q=0.9,*;q=0.5")
        .send()?;
    if !resp.status().is_success() {
        bail!("The page answered {}", resp.status());
    }
    let final_url = resp.url().to_string();
    let html_type = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(|v| v.to_ascii_lowercase())
        .map(|v| v.contains("html") || v.contains("xml"))
        .unwrap_or(false);
    if html_type {
        // The head (title, description, picture) is near the start: 1.5 MB is plenty.
        let mut buf = Vec::new();
        resp.take(1_500_000).read_to_end(&mut buf)?;
        return Ok(Fetched::Page { html: String::from_utf8_lossy(&buf).into_owned(), url: final_url });
    }
    let modified = resp
        .headers()
        .get(reqwest::header::LAST_MODIFIED)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| chrono::DateTime::parse_from_rfc2822(v).ok())
        .map(|d| d.timestamp_millis());
    let data = resp.bytes()?.to_vec();
    if crate::media::sniff(&data).is_none() {
        // Not a picture, video or PDF: treat what came as a page (some servers don't say).
        let head = String::from_utf8_lossy(&data[..data.len().min(1_500_000)]).into_owned();
        if head.to_ascii_lowercase().contains("<html") || head.to_ascii_lowercase().contains("<head") {
            return Ok(Fetched::Page { html: head, url: final_url });
        }
        bail!("That link is not a page, picture, video or PDF Collector can keep");
    }
    Ok(Fetched::File { data, name: name_from_url(&final_url), modified })
}

/// What a web page says about itself: title, description, picture, site name and icon.
#[derive(Default, Debug)]
pub struct PageInfo {
    pub title: Option<String>,
    pub description: Option<String>,
    pub image: Option<String>,
    pub site: Option<String>,
    pub icon: Option<String>,
}

fn clean(s: &str) -> Option<String> {
    let s = decode_entities(s).split_whitespace().collect::<Vec<_>>().join(" ");
    (!s.is_empty()).then_some(s)
}

/// Read a page's title, description, picture (og:image…), site name and icon from its HTML.
pub fn page_info(html: &str, page_url: &str) -> PageInfo {
    let base = url::Url::parse(page_url).ok();
    let resolve = |u: &str| -> Option<String> {
        let u = decode_entities(u.trim());
        if u.is_empty() || u.starts_with("data:") {
            return None;
        }
        match &base {
            Some(b) => b.join(&u).ok().map(|x| x.to_string()),
            None => url::Url::parse(&u).ok().map(|x| x.to_string()),
        }
    };
    let lower = html.to_ascii_lowercase(); // ASCII only: byte offsets must match `html`
    // Only the head matters; a page without </head> is read up to its body.
    let head_end = lower.find("</head").or_else(|| lower.find("<body")).unwrap_or(lower.len());
    let mut metas: Vec<(String, String)> = Vec::new();
    let mut icons: Vec<(i32, String)> = Vec::new();
    let mut image_src: Option<String> = None;
    let mut from = 0;
    while let Some(pos) = lower[from..head_end].find('<') {
        let start = from + pos;
        let Some(end) = lower[start..].find('>').map(|e| start + e) else { break };
        let tag = &html[start..end];
        let tl = &lower[start..end];
        if tl.starts_with("<meta") {
            let key = attr(tag, "property").or_else(|| attr(tag, "name")).or_else(|| attr(tag, "itemprop"));
            if let (Some(k), Some(v)) = (key, attr(tag, "content")) {
                metas.push((k.to_ascii_lowercase(), v));
            }
        } else if tl.starts_with("<link") {
            let rel = attr(tag, "rel").unwrap_or_default().to_ascii_lowercase();
            if let Some(href) = attr(tag, "href") {
                if rel.split_whitespace().any(|r| r == "icon") || rel.contains("apple-touch-icon") {
                    // Bigger icons are nicer; an SVG can't be read here.
                    let size = attr(tag, "sizes").and_then(|s| s.split('x').next().and_then(|n| n.parse::<i32>().ok())).unwrap_or(16);
                    let score = if rel.contains("apple-touch-icon") { 180 } else { size };
                    if !href.to_ascii_lowercase().ends_with(".svg") {
                        icons.push((score, href));
                    }
                } else if rel == "image_src" {
                    image_src = Some(href);
                }
            }
        }
        from = end + 1;
    }
    let meta = |keys: &[&str]| keys.iter().find_map(|k| metas.iter().find(|(mk, v)| mk == k && !v.trim().is_empty()).map(|(_, v)| v.clone()));
    let title_tag = lower.find("<title").and_then(|t| {
        let open = t + lower[t..].find('>')? + 1;
        let close = open + lower[open..].find("</title")?;
        Some(html[open..close].to_string())
    });
    icons.sort_by(|a, b| b.0.cmp(&a.0));
    let icon = icons
        .into_iter()
        .find_map(|(_, h)| resolve(&h))
        .or_else(|| base.as_ref().and_then(|b| b.join("/favicon.ico").ok()).map(|u| u.to_string()));
    PageInfo {
        title: meta(&["og:title", "twitter:title"]).or(title_tag).and_then(|t| clean(&t)),
        description: meta(&["og:description", "twitter:description", "description"]).and_then(|t| clean(&t)),
        image: meta(&["og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src", "image"])
            .or(image_src)
            .and_then(|u| resolve(&u)),
        site: meta(&["og:site_name", "application-name"]).and_then(|t| clean(&t)),
        icon,
    }
}

/// A small icon (the site's favicon), as a PNG data URL of at most 64 px; None if it can't be read.
pub fn icon_data_url(url: &str) -> Option<String> {
    use base64::Engine;
    let resp = client(15).ok()?.get(url).send().ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let bytes = resp.bytes().ok()?;
    if bytes.len() > 2_000_000 {
        return None;
    }
    let img = image::load_from_memory(&bytes).ok()?;
    let img = if img.width() > 64 || img.height() > 64 { img.thumbnail(64, 64) } else { img };
    let mut png = Vec::new();
    img.write_to(&mut std::io::Cursor::new(&mut png), image::ImageFormat::Png).ok()?;
    Some(format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(png)))
}

/// A file name from the last part of a link ("photo.jpg" → "photo").
fn name_from_url(url: &str) -> String {
    url::Url::parse(url)
        .ok()
        .and_then(|u| u.path_segments().and_then(|s| s.filter(|x| !x.is_empty()).last().map(|s| s.to_string())))
        .map(|s| {
            let s = urlencoding_decode(&s);
            s.rsplit_once('.').map(|(a, _)| a.to_string()).unwrap_or(s)
        })
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Download".into())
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
    fn page_details() {
        let html = r#"<html><head><title>Plain &amp; simple</title>
            <meta property="og:title" content="Caf&eacute; &#233; &#x2014; ok">
            <meta name="description" content="  A   page
               about things ">
            <meta property="og:image" content="/img/cover.jpg">
            <meta property="og:site_name" content="Example">
            <link rel="icon" href="/fav-32.png" sizes="32x32">
            <link rel="apple-touch-icon" href="https://cdn.example.com/touch.png">
            </head><body><meta property="og:image" content="ignored.jpg"></body></html>"#;
        let i = page_info(html, "https://www.example.com/a/b");
        assert_eq!(i.title.as_deref(), Some("Caf&eacute; é — ok"));
        assert_eq!(i.description.as_deref(), Some("A page about things"));
        assert_eq!(i.image.as_deref(), Some("https://www.example.com/img/cover.jpg"));
        assert_eq!(i.site.as_deref(), Some("Example"));
        assert_eq!(i.icon.as_deref(), Some("https://cdn.example.com/touch.png"));
        let bare = page_info("<title> Only a title </title>", "https://x.org/");
        assert_eq!(bare.title.as_deref(), Some("Only a title"));
        assert_eq!(bare.icon.as_deref(), Some("https://x.org/favicon.ico"));
    }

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
