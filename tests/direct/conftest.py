"""Windows compatibility shim for gltest's direct-mode loader.

gltest injects the GenLayer message by writing it to a tempfile, dup2-ing it
over stdin, then unlinking the path. On Windows the unlink raises WinError 32
because the file is still open through the duplicated descriptor. Deleting a
busy temp file is best-effort cleanup, so we make unlink tolerant while the
loader module is in use. No-op on POSIX.
"""

import os
import sys
import tempfile

if sys.platform == "win32":
    import gltest.direct.loader  # noqa: F401  (ensure the module is loaded)

    _real_unlink = os.unlink

    def _tolerant_unlink(path, *args, **kwargs):
        try:
            _real_unlink(path, *args, **kwargs)
        except PermissionError:
            # Only swallow the error for busy files inside the temp dir;
            # anything else is a real failure and must surface.
            if not str(path).startswith(tempfile.gettempdir()):
                raise

    os.unlink = _tolerant_unlink
