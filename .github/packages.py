"""Validate the four Power Platform downloads and attach missing release assets."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
from xml.etree import ElementTree as ET
from zipfile import ZipFile

PACKAGES = {
    ("Vox", True): "Vox_managed.zip",
    ("VoxCopilot", True): "optional/VoxCopilot_managed.zip",
    ("Vox", False): "unmanaged/Vox_unmanaged.zip",
    ("VoxCopilot", False): "unmanaged/VoxCopilot_unmanaged.zip",
}


def validate(root):
    assets = {}
    versions = {}
    for (name, managed), relative in PACKAGES.items():
        path = root / relative
        manifest = root / "src/solution" / name / "src/Other/Solution.xml"
        version = ET.parse(manifest).findtext("SolutionManifest/Version")
        with ZipFile(path) as archive:
            if archive.testzip() is not None:
                raise ValueError(f"Corrupt archive: {path.name}")
            info = ET.fromstring(archive.read("solution.xml")).find("SolutionManifest")
            identity = tuple(info.findtext(k) for k in ("UniqueName", "Managed", "Version"))
            if not version or identity != (name, str(int(managed)), version):
                raise ValueError(f"{path.name} does not match the solution name, type or version")
            if name == "Vox":
                config, = [p for p in archive.namelist() if p.endswith("/.pa/power.config.json")]
                binding = json.loads(archive.read(config))
                if any(binding.get(k) != "00000000-0000-0000-0000-000000000000" for k in ("appId", "environmentId")):
                    raise ValueError(f"Development binding in {path.name}")
        versions[name] = version
        assets[path.name] = (path, "sha256:" + hashlib.sha256(path.read_bytes()).hexdigest())
        print(f"Verified {path.name} ({version})")
    return "v" + versions["Vox"], assets


def gh(*args):
    return subprocess.check_output(["gh", *args], text=True).strip()


def notes(tag):
    url = f"https://github.com/UseVox/vox/releases/download/{tag}"
    docs = f"https://github.com/UseVox/vox/blob/{tag}/docs"
    return f"""**Most installations only need Vox_managed.zip.** Choose one row below. If you want AI Builder or Copilot Studio, import the add-on from the same row after Vox.

| Use | Install first | Optional add-on |
| --- | --- | --- |
| Install Vox | [Vox_managed.zip]({url}/Vox_managed.zip) | [VoxCopilot_managed.zip]({url}/VoxCopilot_managed.zip) |
| Customise Vox in a development environment | [Vox_unmanaged.zip]({url}/Vox_unmanaged.zip) | [VoxCopilot_unmanaged.zip]({url}/VoxCopilot_unmanaged.zip) |

In [Power Apps](https://make.powerapps.com/), select your Dynamics 365 environment and choose **Solutions → Import solution**. Upload each ZIP separately without extracting it.

[Installation guide]({docs}/install.md) · [Connect Foundry]({docs}/foundry.md)

[Website](https://usevox.io/) · [Try the demo](https://demo.usevox.io/) · [User guide](https://usevox.io/guide/)"""


def sync(tag, assets, draft):
    repo = os.environ["GITHUB_REPOSITORY"]
    if draft:
        gh("release", "create", tag, "--draft", "--target", os.environ["GITHUB_SHA"],
           "--title", f"Vox for Dynamics 365 · {tag[1:]}", "--notes", notes(tag),
           "--repo", repo, *(str(path) for path, _ in assets.values()))

    def remote():
        response = gh("release", "view", tag, "--repo", repo, "--json", "assets")
        return {a["name"]: a.get("digest") for a in json.loads(response)["assets"]}

    existing = remote()
    expected = {name: digest for name, (_, digest) in assets.items()}
    for name in existing.keys() & expected.keys():
        if existing[name] != expected[name]:
            raise ValueError(f"Different asset already exists: {name}")
    missing = [str(path) for name, (path, _) in assets.items() if name not in existing]
    if missing:
        gh("release", "upload", tag, *missing, "--repo", repo)
    if not expected.items() <= remote().items():
        raise ValueError("Release verification failed")
    print(f"Verified all four GitHub downloads for {tag}")


if __name__ == "__main__":
    args = argparse.ArgumentParser()
    args.add_argument("--root", type=Path, default=Path.cwd())
    action = args.add_mutually_exclusive_group()
    action.add_argument("--draft", action="store_true")
    action.add_argument("--release")
    options = args.parse_args()
    tag, assets = validate(options.root)
    if options.release and options.release != tag:
        raise ValueError(f"Release must match {tag}")
    if options.release or options.draft:
        sync(tag, assets, options.draft)
