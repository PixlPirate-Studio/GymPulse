import io

LANCZOS = BICUBIC = BILINEAR = NEAREST = 1


def _kind(data):
    if data[:3] == b"\xff\xd8\xff":
        return "JPEG"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "PNG"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "WEBP"
    if data[4:12] in (b"ftypheic", b"ftypheix", b"ftypmif1", b"ftypmsf1"):
        return "HEIC"
    if data[:6] in (b"GIF87a", b"GIF89a"):
        return "GIF"
    return None


class _Img:
    def __init__(self, data, fmt):
        self._data, self.format, self.mode = data, fmt, "RGB"
        self.size = (0, 0)
        self.info = {}

    def verify(self):
        return None

    def convert(self, mode=None):
        return self

    def copy(self):
        return _Img(self._data, self.format)

    def thumbnail(self, size, *a, **k):
        return None

    def resize(self, size, *a, **k):
        return self

    def save(self, fp, fmt=None, **k):
        if hasattr(fp, "write"):
            fp.write(self._data)
        else:
            with io.open(fp, "wb") as f:
                f.write(self._data)

    @property
    def width(self):
        return self.size[0]

    @property
    def height(self):
        return self.size[1]


def open(fp, *a, **k):
    data = fp.read() if hasattr(fp, "read") else io.open(fp, "rb").read()
    fmt = _kind(data)
    if not fmt:
        raise OSError("cannot identify image file")
    return _Img(data, fmt)
