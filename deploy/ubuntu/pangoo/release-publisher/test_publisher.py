"""Ubuntu offline release tests. No real Bun, services, release paths or sudo."""

import hashlib
import io
import json
import os
import subprocess
import sys
import tarfile
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from importlib.machinery import SourceFileLoader
from importlib.util import module_from_spec, spec_from_loader
from pathlib import Path
from unittest.mock import Mock, patch


def load_publisher():
    loader = SourceFileLoader("publisher", str(Path(__file__).with_name("pangoo-release")))
    publisher = module_from_spec(spec_from_loader(loader.name, loader))
    loader.exec_module(publisher)
    return publisher


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        pub = self.pub = load_publisher()
        pub.BASE_DIR = pub.UPLOAD_DIR = root
        pub.RELEASES_DIR = root / "releases"
        pub.CURRENT_LINK = root / "current"
        self.previous = pub.RELEASES_DIR / "previous"
        self.previous.mkdir(parents=True)
        (self.previous / ".env").write_text("EXAMPLE=true")
        pub.CURRENT_LINK.symlink_to(self.previous)
        self.candidate = pub.RELEASES_DIR / "candidate"
        archive = root / "candidate.tar.gz"
        with tarfile.open(archive, "w:gz") as tar:
            for directory in ("apps/app", "apps/agent"):
                member = tarfile.TarInfo(directory)
                member.type = tarfile.DIRTYPE
                tar.addfile(member)
        self.request = {
            "release": "candidate",
            "tarball": archive.name,
            "sha256": hashlib.sha256(archive.read_bytes()).hexdigest(),
        }
        pub.disk_stats = lambda: {"availBytes": 100 * 1024**3, "usedPct": 10}
        pub.restart_and_verify = Mock(return_value={"apiHealth": 200})
        pub.INSTALL_TIMEOUT_S = 0.25
        pub.BUN_BIN = str(root / "fake-bun")
        self.attempts = root / "attempts"
        self.errors = io.StringIO()
        self.builds = []
        run = subprocess.run

        def local_run(argv, **options):
            if argv[0] == "/usr/bin/chown":
                return
            self.assertEqual(argv[:4], ["/usr/sbin/runuser", "-u", "cs", "--"])
            self.assertEqual(pub.CURRENT_LINK.resolve(), self.previous)
            if "install" in argv:
                self.assertIn("--frozen-lockfile", argv)
                return run(argv[4:], timeout=4, **options)
            self.builds.append(argv[4:])
            return subprocess.CompletedProcess(argv, 0)

        pub.subprocess = Mock(run=local_run)

    def publish(self, install):
        bun = Path(self.pub.BUN_BIN)
        bun.write_text(f"""#!/bin/sh
echo attempt >> ../../attempts
test ! -e partial || exit 9
{install}
""")
        bun.chmod(0o755)
        with redirect_stdout(io.StringIO()), redirect_stderr(self.errors):
            self.pub.handle_publish(self.request)

    def check_failed(self, attempts):
        self.assertEqual(len(self.attempts.read_text().splitlines()), attempts)
        self.assertEqual(self.pub.CURRENT_LINK.resolve(), self.previous)
        self.assertFalse(self.candidate.exists())
        self.pub.restart_and_verify.assert_not_called()
        self.assertEqual(self.builds, [])

    def test_success_installs_once(self):
        self.publish("exit 0")
        self.assertEqual(self.attempts.read_text(), "attempt\n")
        self.assertEqual(self.pub.CURRENT_LINK.resolve(), self.candidate)
        self.assertEqual(len(self.builds), 3)
        self.pub.restart_and_verify.assert_called_once_with(False)

    def test_lockfile_failure_is_not_retried(self):
        with self.assertRaises(SystemExit):
            self.publish("echo lockfile-error >&2; exit 1")
        self.check_failed(1)
        self.assertIn("lockfile-error", self.errors.getvalue())

    def test_killed_before_deadline_is_not_retried(self):
        with self.assertRaises(SystemExit):
            self.publish("exit 137")
        self.check_failed(1)

    def test_no_concurrent_publish_or_rollback(self):
        pub = self.pub
        pub.handle_publish = Mock()
        pub.handle_rollback = Mock()
        with (pub.BASE_DIR / ".release.lock").open("a") as lock:
            pub.fcntl.flock(lock, pub.fcntl.LOCK_EX)
            for action in ("publish", "rollback"):
                request = io.StringIO(json.dumps({"action": action}))
                with (
                    patch.object(os, "geteuid", return_value=0),
                    patch.object(sys, "argv", ["publisher"]),
                    patch.object(sys, "stdin", request),
                    redirect_stderr(self.errors),
                    self.assertRaises(SystemExit),
                ):
                    pub.main()
        pub.handle_publish.assert_not_called()
        pub.handle_rollback.assert_not_called()
        self.assertEqual(self.errors.getvalue().count("in progress"), 2)

    def test_timeout_cleans_partial_install_and_retries_once(self):
        self.publish("""
if test "$(wc -l < ../../attempts)" = 1; then
    touch partial
    (trap '' TERM; sleep 2; echo leaked >> ../../attempts) &
    wait
fi
""")
        self.assertEqual(self.attempts.read_text(), "attempt\nattempt\n")
        self.assertEqual(self.pub.CURRENT_LINK.resolve(), self.candidate)
        self.pub.restart_and_verify.assert_called_once_with(False)

    def test_repeated_timeout_aborts_before_build(self):
        with self.assertRaises(SystemExit):
            self.publish("touch partial; sleep 2")
        self.check_failed(2)
        self.assertIn("timed out", self.errors.getvalue())

    def test_housekeeping_failure_does_not_delete_active_release(self):
        self.pub.prune_old_releases = Mock(side_effect=OSError("prune failed"))
        with self.assertRaises(SystemExit):
            self.publish("exit 0")
        self.assertEqual(self.pub.CURRENT_LINK.resolve(strict=True), self.candidate)
        self.assertTrue((self.candidate / ".env").is_file())


if __name__ == "__main__":
    unittest.main()
