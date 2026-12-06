//! Search by image: sends a smaller copy of an item's picture to a reverse image search site
//! and gives back the page with the results, to open in the browser.
//!
//! None of these sites has a public upload API; these are the same requests their own pages make
//! when you upload a picture. If one stops working, the caller falls back to copying the picture
//! and opening the site, where it can be pasted with Ctrl+V.

use anyhow::{Result, anyhow, bail};
use image::{ImageFormat, imageops::FilterType};
use reqwest::blocking::{Client, multipart};
use std::io::Cursor;
use std::path::Path;
use std::time::Duration;

/// Longest side of the copy sent: plenty for finding the image, small enough to send quickly.
const MAX_SIDE: u32 = 1200;

pub fn engine_home(engine: &str) -> &'static str {
    match engine {
        "bing" => "https://www.bing.com/images/feed",
        "yandex" => "https://yandex.com/images/",
        "tineye" => "https://tineye.com/",
        _ => "https://lens.google.com/",
    }
}

/// A JPEG of the picture, at most MAX_SIDE on its longest side.
pub fn search_jpeg(path: &Path) -> Result<Vec<u8>> {
    let img = crate::media::decode_file(path)?;
    let img = if img.width().max(img.height()) > MAX_SIDE {
        img.resize(MAX_SIDE, MAX_SIDE, FilterType::Triangle)
    } else {
        img
    };
    let mut out = Vec::new();
    img.to_rgb8().write_to(&mut Cursor::new(&mut out), ImageFormat::Jpeg)?;
    Ok(out)
}

fn client(follow: bool) -> Result<Client> {
    Ok(Client::builder()
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36")
        .timeout(Duration::from_secs(60))
        .redirect(if follow { reqwest::redirect::Policy::limited(5) } else { reqwest::redirect::Policy::none() })
        .build()?)
}

fn part(jpeg: &[u8]) -> Result<multipart::Part> {
    Ok(multipart::Part::bytes(jpeg.to_vec()).file_name("image.jpg").mime_str("image/jpeg")?)
}

/// Where the site sent us after the upload (Google and Bing answer with a redirect).
fn redirect_target(resp: reqwest::blocking::Response) -> Result<String> {
    if !resp.status().is_redirection() {
        bail!("unexpected answer ({})", resp.status());
    }
    let loc = resp
        .headers()
        .get(reqwest::header::LOCATION)
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| anyhow!("no results page"))?;
    Ok(loc.to_string())
}

/// Google ties the results page to whoever uploaded the picture: a page opened from a link the
/// app got ("visual search expired") shows nothing. So for Google the browser itself uploads it:
/// a small local page holds the picture and sends it to Google Lens as soon as it opens, like
/// choosing a file on Lens's own page. Returns that page's path (in the temporary folder).
pub fn browser_upload_page(jpeg: &[u8]) -> Result<std::path::PathBuf> {
    use base64::Engine;
    let dir = std::env::temp_dir().join("collector-search");
    std::fs::create_dir_all(&dir)?;
    // Pages from earlier searches: the browser has read them long ago.
    if let Ok(old) = std::fs::read_dir(&dir) {
        for f in old.flatten() {
            let stale = f.metadata().and_then(|m| m.modified()).map(|t| t.elapsed().unwrap_or_default() > Duration::from_secs(600)).unwrap_or(true);
            if stale {
                let _ = std::fs::remove_file(f.path());
            }
        }
    }
    let b64 = base64::engine::general_purpose::STANDARD.encode(jpeg);
    let html = format!(
        r#"<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Google Lens</title>
<style>body{{font:15px system-ui,sans-serif;background:#121214;color:#bbb;display:grid;place-items:center;height:100vh;margin:0}}</style></head>
<body><p id="msg">Collector → Google Lens…</p>
<form id="f" method="POST" enctype="multipart/form-data" action="https://lens.google.com/v3/upload"><input type="file" name="encoded_image" id="i" hidden></form>
<script>
try {{
  const b = atob("{b64}");
  const bytes = new Uint8Array(b.length);
  for (let k = 0; k < b.length; k++) bytes[k] = b.charCodeAt(k);
  const dt = new DataTransfer();
  dt.items.add(new File([bytes], "image.jpg", {{ type: "image/jpeg" }}));
  document.getElementById("i").files = dt.files;
  document.getElementById("f").submit();
}} catch (e) {{
  document.getElementById("msg").textContent = "Could not send the picture: " + e;
}}
</script></body></html>"#
    );
    let path = dir.join(format!("{}.html", uuid::Uuid::new_v4().simple()));
    std::fs::write(&path, html)?;
    Ok(path)
}

/// Uploads the picture and returns the link to the results page.
pub fn upload(engine: &str, jpeg: &[u8]) -> Result<String> {
    match engine {
        "google" => {
            let form = multipart::Form::new().part("encoded_image", part(jpeg)?);
            let resp = client(false)?.post("https://lens.google.com/v3/upload").multipart(form).send()?;
            redirect_target(resp)
        }
        "bing" => {
            use base64::Engine;
            let b64 = base64::engine::general_purpose::STANDARD.encode(jpeg);
            let form = multipart::Form::new().text("imageBin", b64).text("cbir", "sbi");
            let resp = client(false)?
                .post("https://www.bing.com/images/search?view=detailv2&iss=sbiupload")
                .multipart(form)
                .send()?;
            let to = redirect_target(resp)?;
            Ok(if to.starts_with('/') { format!("https://www.bing.com{to}") } else { to })
        }
        "yandex" => {
            let form = multipart::Form::new().part("upfile", part(jpeg)?);
            let text = client(true)?
                .post("https://yandex.com/images/search")
                .query(&[
                    ("rpt", "imageview"),
                    ("format", "json"),
                    ("request", r#"{"blocks":[{"block":"b-page_type_search-by-image__link"}]}"#),
                ])
                .multipart(form)
                .send()?
                .text()?;
            let v: serde_json::Value = serde_json::from_str(&text).map_err(|_| anyhow!("unexpected answer"))?;
            let cbir = v["blocks"][0]["params"]["cbirId"].as_str().ok_or_else(|| anyhow!("no results page"))?;
            let mut u = url::Url::parse("https://yandex.com/images/search")?;
            u.query_pairs_mut().append_pair("rpt", "imageview").append_pair("cbir_id", cbir);
            Ok(u.to_string())
        }
        "tineye" => {
            let form = multipart::Form::new().part("image", part(jpeg)?);
            let text = client(true)?
                .post("https://tineye.com/api/v1/result_json/?sort=score&order=desc")
                .multipart(form)
                .send()?
                .text()?;
            let v: serde_json::Value = serde_json::from_str(&text).map_err(|_| anyhow!("unexpected answer"))?;
            let hash = v["query_hash"].as_str().filter(|h| h.chars().all(|c| c.is_ascii_hexdigit())).ok_or_else(|| anyhow!("no results page"))?;
            Ok(format!("https://tineye.com/search/{hash}?sort=size&order=desc"))
        }
        _ => bail!("Unknown search site"),
    }
}

#[cfg(test)]
mod tests {
    #[test]
    #[ignore = "needs COLLECTOR_TEST_IMAGE"]
    fn google_page() {
        let path = std::env::var("COLLECTOR_TEST_IMAGE").unwrap();
        let jpeg = super::search_jpeg(std::path::Path::new(&path)).unwrap();
        println!("page: {}", super::browser_upload_page(&jpeg).unwrap().display());
    }

    #[test]
    #[ignore = "needs the internet and COLLECTOR_TEST_IMAGE"]
    fn upload_to_each_site() {
        let path = std::env::var("COLLECTOR_TEST_IMAGE").unwrap();
        let jpeg = super::search_jpeg(std::path::Path::new(&path)).unwrap();
        for e in ["google", "bing", "yandex", "tineye"] {
            match super::upload(e, &jpeg) {
                Ok(u) => println!("{e}: OK {u}"),
                Err(err) => println!("{e}: FAILED {err:#}"),
            }
        }
    }
}
