#!/usr/bin/env python3
"""Export every Notion page your integration can access to Markdown files.

Setup:
  pip install requests
  # PowerShell: $env:NOTION_TOKEN="your-token"
  python notion_export.py archive
"""
import os
import re
import sys
import time
from pathlib import Path

import requests

API = "https://api.notion.com/v1"
session = requests.Session()


def call(method, path, **kwargs):
    """Make an API request, retrying on rate limits and temporary errors."""
    for attempt in range(6):
        response = session.request(method, f"{API}{path}", timeout=60, **kwargs)
        if response.status_code in (429, 500, 502, 503, 504):
            time.sleep(float(response.headers.get("Retry-After", 2**attempt)))
            continue
        response.raise_for_status()
        return response.json()
    response.raise_for_status()


def all_pages():
    body = {"filter": {"property": "object", "value": "page"}, "page_size": 100}
    while True:
        data = call("POST", "/search", json=body)
        yield from data["results"]
        if not data["has_more"]:
            return
        body["start_cursor"] = data["next_cursor"]


def children(block_id):
    params = {"page_size": 100}
    while True:
        data = call("GET", f"/blocks/{block_id}/children", params=params)
        yield from data["results"]
        if not data["has_more"]:
            return
        params["start_cursor"] = data["next_cursor"]


def text(rich):
    out = []
    for item in rich:
        value = item["plain_text"]
        annotations = item.get("annotations", {})
        if value.strip():
            if annotations.get("code"):
                value = f"`{value}`"
            if annotations.get("bold"):
                value = f"**{value}**"
            if annotations.get("italic"):
                value = f"*{value}*"
            if annotations.get("strikethrough"):
                value = f"~~{value}~~"
        if item.get("href"):
            value = f"[{value}]({item['href']})"
        out.append(value)
    return "".join(out)


def table(block):
    rows = [
        "| " + " | ".join(text(cell).replace("|", "\\|") for cell in row["table_row"]["cells"]) + " |"
        for row in children(block["id"])
    ]
    if rows:
        width = block["table"]["table_width"]
        rows.insert(1, "|" + " --- |" * width)
    return rows


def render(block):
    kind = block["type"]
    data = block[kind]
    body = text(data.get("rich_text", []))

    if kind == "table":
        return table(block) + [""]
    if kind in ("child_page", "child_database"):
        return [f"_Subpage: {data['title']}_", ""]

    prefixes = {
        "heading_1": "# ",
        "heading_2": "## ",
        "heading_3": "### ",
        "heading_4": "#### ",
        "bulleted_list_item": "- ",
        "numbered_list_item": "1. ",
        "quote": "> ",
        "callout": "> ",
        "toggle": "- ",
    }

    if kind == "code":
        code = "".join(item["plain_text"] for item in data["rich_text"])
        lines = [f"```{data.get('language', '')}", *code.split("\n"), "```"]
    elif kind == "to_do":
        lines = [f"- [{'x' if data['checked'] else ' '}] {body}"]
    elif kind == "divider":
        lines = ["---"]
    elif kind == "equation":
        lines = [f"$${data['expression']}$$"]
    elif kind in ("image", "file", "pdf", "video", "audio"):
        url = data.get(data.get("type", ""), {}).get("url", "")
        caption = text(data.get("caption", [])) or kind
        lines = [f"[{caption}]({url})"]
    elif kind in ("bookmark", "embed", "link_preview"):
        lines = [data.get("url", "")]
    else:
        lines = [prefixes.get(kind, "") + body]

    if block["has_children"]:
        indent = "  " if kind in (
            "bulleted_list_item",
            "numbered_list_item",
            "to_do",
            "toggle",
        ) else ""
        for child in children(block["id"]):
            lines += [indent + line for line in render(child)]

    if kind not in ("bulleted_list_item", "numbered_list_item", "to_do"):
        lines.append("")
    return lines


def title_of(page):
    for prop in page["properties"].values():
        if prop["type"] == "title":
            return "".join(item["plain_text"] for item in prop["title"]) or "Untitled"
    return "Untitled"


def main():
    token = os.environ.get("NOTION_TOKEN")
    if not token:
        sys.exit("Set the NOTION_TOKEN environment variable first.")
    session.headers.update(
        {
            "Authorization": f"Bearer {token}",
            "Notion-Version": "2022-06-28",
        }
    )

    out = Path(sys.argv[1] if len(sys.argv) > 1 else "notion_export")
    out.mkdir(parents=True, exist_ok=True)

    saved = failed = 0
    for page in all_pages():
        title = title_of(page)
        try:
            lines = [f"# {title}", "", f"Source: {page['url']}", ""]
            for block in children(page["id"]):
                lines += render(block)
            safe = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", title)[:80].strip(" .") or "Untitled"
            path = out / f"{safe} - {page['id'].replace('-', '')}.md"
            path.write_text("\n".join(lines), encoding="utf-8")
            saved += 1
            print(f"Saved: {title}")
        except (requests.RequestException, OSError) as error:
            failed += 1
            print(f"FAILED: {title}: {error}", file=sys.stderr)

    print(f"\nDone. {saved} saved, {failed} failed. Folder: {out.resolve()}")
    if not saved and not failed:
        print("No pages found. Check that you shared pages with your integration.")


if __name__ == "__main__":
    main()
