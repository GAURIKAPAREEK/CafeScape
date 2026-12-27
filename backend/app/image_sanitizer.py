from __future__ import annotations

from io import BytesIO
from fastapi import HTTPException, status
from PIL import Image, ImageOps, UnidentifiedImageError

MAX_CAFE_PHOTO_BYTES = 5 * 1024 * 1024  # 5 MB
MAX_IMAGE_DIMENSION = 4096

_FORMAT_META: dict[str, tuple[str, str]] = {
    "JPEG": ("jpg", "image/jpeg"),
    "PNG": ("png", "image/png"),
    "WEBP": ("webp", "image/webp"),
}


def sanitize_cafe_image(raw_bytes: bytes) -> tuple[bytes, str, str]:
    """
    Strictly validate and re-encode an uploaded image using Pillow:
    - Ignores client-supplied Content-Type and filename extensions.
    - Verifies actual decoded image structure (rejects spoofed/corrupt payloads).
    - Applies EXIF orientation, strips all EXIF/GPS/metadata, and re-encodes.
    Returns (clean_bytes, safe_extension, canonical_mime).
    """
    if not raw_bytes:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded image file is empty.")
    if len(raw_bytes) > MAX_CAFE_PHOTO_BYTES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Image must be 5 MB or smaller.")

    try:
        with Image.open(BytesIO(raw_bytes)) as probe:
            detected_format = (probe.format or "").upper()
            probe.verify()
    except (UnidentifiedImageError, OSError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid image content. Upload a genuine JPEG, PNG, or WebP file.",
        )

    if detected_format not in _FORMAT_META:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported image format. Only JPEG, PNG, and WebP are allowed.",
        )

    ext, mime = _FORMAT_META[detected_format]

    try:
        with Image.open(BytesIO(raw_bytes)) as img:
            img = ImageOps.exif_transpose(img)
            if img.width > MAX_IMAGE_DIMENSION or img.height > MAX_IMAGE_DIMENSION:
                img.thumbnail((MAX_IMAGE_DIMENSION, MAX_IMAGE_DIMENSION), Image.Resampling.LANCZOS)

            if detected_format == "JPEG" and img.mode not in ("RGB", "L"):
                img = img.convert("RGB")
            elif detected_format in ("PNG", "WEBP") and img.mode not in ("RGB", "RGBA", "L", "LA"):
                img = img.convert("RGBA")

            # Recreate pixel buffer to guarantee all EXIF/GPS/XMP chunks are stripped
            clean_img = Image.new(img.mode, img.size)
            clean_img.putdata(list(img.getdata()))

            out = BytesIO()
            save_kwargs: dict = {"optimize": True}
            if detected_format == "JPEG":
                save_kwargs["quality"] = 88
            elif detected_format == "WEBP":
                save_kwargs["quality"] = 86
            clean_img.save(out, format=detected_format, **save_kwargs)
            return out.getvalue(), ext, mime
    except (OSError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Could not process uploaded image.",
        )
