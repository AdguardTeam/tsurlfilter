"""Convert the pinned ABP and eyeo HTML pages to normalized Markdown."""

import sys
from html.parser import HTMLParser

SKIP = {"script", "style", "nav", "header", "footer", "svg", "noscript"}


class Converter(HTMLParser):
    """Keep headings, code, examples, lists, and table cells."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out = []
        self.buf = []
        self.skip = 0
        self.pre = 0
        self.code = 0
        self.hid = None

    def flush(self):
        """Flush one normalized block."""
        text = "".join(self.buf)
        self.buf = []
        if self.pre:
            return text
        text = " ".join(text.split())
        if text:
            self.out.append(text)
        return ""

    def handle_starttag(self, tag, attrs):
        """Start a supported HTML element."""
        if tag in SKIP:
            self.skip += 1
            return
        if self.skip:
            return
        if tag == "pre":
            self.flush()
            self.pre += 1
            self.buf = []
        elif tag in ("h1", "h2", "h3", "h4", "h5"):
            self.flush()
            self.hid = dict(attrs).get("id")
            self.buf.append("#" * int(tag[1]) + " ")
        elif tag == "code" and not self.pre:
            self.buf.append("`")
            self.code += 1
        elif tag in ("p", "div", "li", "tr", "br", "section", "table"):
            self.flush()
            if tag == "li":
                self.buf.append("- ")
        elif tag in ("td", "th"):
            self.buf.append(" | ")

    def handle_endtag(self, tag):
        """End a supported HTML element."""
        if tag in SKIP:
            self.skip = max(0, self.skip - 1)
            return
        if self.skip:
            return
        if tag == "pre":
            text = "".join(self.buf)
            self.buf = []
            self.pre -= 1
            self.out.append("```\n" + text.strip("\n") + "\n```")
        elif tag == "code" and not self.pre:
            self.buf.append("`")
            self.code -= 1
        elif tag in ("h1", "h2", "h3", "h4", "h5"):
            if self.hid:
                self.buf.append(" {#" + self.hid + "}")
                self.hid = None
            self.flush()
        elif tag in ("p", "div", "li", "tr", "table"):
            self.flush()

    def handle_data(self, data):
        """Retain text outside skipped elements."""
        if not self.skip:
            self.buf.append(data)


def main():
    """Read HTML from stdin and write normalized Markdown to stdout."""
    converter = Converter()
    converter.feed(sys.stdin.read())
    converter.flush()
    sys.stdout.write("\n\n".join(converter.out) + "\n")


if __name__ == "__main__":
    main()
