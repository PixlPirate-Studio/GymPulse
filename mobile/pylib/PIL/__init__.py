"""A tiny stand-in for Pillow, used only in the iPhone app.

The phone already shrinks and re-encodes every photo (which also removes location data) before it
reaches here, so saving just writes the photo as it came. Only what GymPulse calls is provided.
"""
__version__ = "0-gympulse-phone"
