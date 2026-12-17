"""Package a file:// client for private HTTP deployments without a TLS certificate."""

import re
from base64 import b64encode
from pathlib import Path


def portable_html(directory: Path, endpoint: str, key: str) -> str:
    """Inline only our production build. Never embed a user's script or audio."""
    page = (directory / "index.html").read_text()
    js = re.search(r'<script [^>]*src="(/assets/[\w.-]+\.js)"></script>', page)
    css = re.search(r'<link rel="stylesheet" [^>]*href="(/assets/[\w.-]+\.css)">', page)
    if not js or not css:
        raise RuntimeError("Rebuild the web client before downloading.")

    def embedded(path, mime):
        data = (directory / path.lstrip("/")).read_bytes()
        return f"data:{mime};base64," + b64encode(data).decode("ascii")

    script = (directory / js[1][1:]).read_text()
    styles = (directory / css[1][1:]).read_text()
    styles = re.sub(r"/assets/[\w.-]+\.woff2", lambda m: embedded(m[0], "font/woff2"), styles)
    page = page.replace(css[0], f"<style>{styles}</style>")
    page = page.replace("/mark.svg", embedded("mark.svg", "image/svg+xml"))
    config = f'<meta name="coach" content="{endpoint}" data-client="{key}">'
    policy = (
        f"default-src 'none'; connect-src {endpoint}; script-src 'unsafe-inline'; "
        "font-src data:; img-src data:; media-src blob:; style-src 'unsafe-inline'; base-uri 'none'"
    )
    page = page.replace(
        "<head>", f'<head><meta http-equiv="Content-Security-Policy" content="{policy}">{config}'
    )
    return page.replace(js[0], f'<script type="module">{script}</script>')
