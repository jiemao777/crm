from contextlib import contextmanager
import grp
import os
from pathlib import Path
import signal
import stat
import subprocess as sp
import tempfile
import time


@contextmanager
def isolated_docker(image_stream, expected_images, data_root, log):
    namespaces = ("mnt", "net")
    if any(os.readlink(f"/proc/self/ns/{name}") == os.readlink(f"/proc/1/ns/{name}") for name in namespaces):
        raise RuntimeError("Independent mount and network namespaces are required")

    socket_target = Path("/run/docker.sock")
    null = Path("/dev/null").stat()
    masked = socket_target.lstat()
    mounts = [line.split(" - ", 1)[0].split() for line in Path("/proc/self/mountinfo").read_text().splitlines()]
    socket_mounts = [fields for fields in mounts if fields[4] == str(socket_target)]
    if (not stat.S_ISCHR(masked.st_mode) or masked.st_rdev != null.st_rdev or not socket_mounts
            or any(item.startswith("shared:") for fields in mounts for item in fields[6:])):
        raise RuntimeError("A private mount namespace with a masked Docker socket is required")

    docker_group = grp.getgrnam("docker").gr_gid
    for host_runtime in ("/run/containerd", "/run/docker", "/var/lib/containerd", "/var/lib/docker"):
        if Path(host_runtime).is_dir():
            sp.run(["mount", "-t", "tmpfs", "-o", "mode=0700", "tmpfs", host_runtime], check=True)
    with tempfile.TemporaryDirectory(prefix="pangoo-dr-docker-", dir=data_root) as data, \
            tempfile.TemporaryDirectory(prefix="pangoo-dr-docker-", dir="/tmp") as runtime:
        runtime = Path(runtime)
        socket = runtime / "docker.sock"
        address = f"unix://{socket}"
        home = runtime / "home"
        home.mkdir(mode=0o700)
        config = runtime / "daemon.json"
        config.write_text('{"features":{"containerd-snapshotter":true}}\n', encoding="utf-8")
        env = {"PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
               "HOME": str(home), "DOCKER_CONFIG": str(home), "XDG_RUNTIME_DIR": str(runtime),
               "TMPDIR": str(runtime)}
        docker = ["docker", "--host", address]
        daemon = sp.Popen([
            "dockerd", "--config-file", config, "--host", address, "--group", str(docker_group),
            "--data-root", data, "--exec-root", runtime / "exec", "--pidfile", runtime / "dockerd.pid",
            "--bridge=none", "--iptables=false", "--ip6tables=false", "--ip-forward=false",
            "--ip-masq=false", "--userland-proxy=false", "--live-restore=false",
        ], env=env, stdout=log, stderr=sp.STDOUT, start_new_session=True)
        mounted = False
        try:
            deadline = time.monotonic() + 90
            while time.monotonic() < deadline:
                if daemon.poll() is not None:
                    raise RuntimeError(f"Isolated dockerd exited with status {daemon.returncode}")
                if socket.exists():
                    try:
                        if sp.run(docker + ["info"], env=env, stdout=sp.DEVNULL, stderr=sp.DEVNULL, timeout=3).returncode == 0:
                            break
                    except sp.TimeoutExpired:
                        pass
                time.sleep(0.5)
            else:
                raise TimeoutError("Isolated dockerd did not become ready")

            sp.run(docker + ["image", "load"], env=env, stdin=image_stream, stdout=log, stderr=sp.STDOUT, check=True)
            for reference, expected_id in expected_images.items():
                actual_id = sp.check_output(docker + ["image", "inspect", "--format", "{{.Id}}", reference], env=env, text=True).strip()
                if actual_id != expected_id:
                    raise ValueError(f"Unexpected image ID for {reference}")
            os.chown(socket, 0, docker_group)
            socket.chmod(0o660)
            sp.run(["mount", "--bind", socket, socket_target], env=env, check=True)
            mounted = True
            yield
        finally:
            try:
                if mounted:
                    sp.run(["umount", socket_target], env=env, check=True)
            finally:
                if daemon.poll() is None:
                    daemon.terminate()
                    try:
                        daemon.wait(timeout=20)
                    except sp.TimeoutExpired:
                        pass
                try:
                    os.killpg(daemon.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                daemon.wait(timeout=10)
                if os.path.ismount(data) or any(line.split(" - ",1)[0].split()[4] == data for line in Path("/proc/self/mountinfo").read_text().splitlines()):
                    sp.run(["umount","--recursive",data],check=True)
