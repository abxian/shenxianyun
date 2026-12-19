"""Offline release planning checks. No credentials or network required."""
import base64
import json
import runpy
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sync = runpy.run_path(str(HERE / "nas-sync-release-to-dufs.py"))


class WebViewPlan(unittest.TestCase):
    def setUp(self):
        names = ["x64-setup.exe", "arm64-setup.exe", "aarch64.dmg", "x64.dmg", "amd64.deb"]
        for arch in ("arm64", "x64"):
            names.extend(arch + "_fixed_webview2-setup.exe" + suffix for suffix in ("", ".sig"))
        names = ["Clash.Verge_1.2.3_" + name for name in names] + ["Clash.Verge-1.2.3-1.x86_64.rpm"]
        self.assets = {n: dict(name=n, size=1, digest="sha256:" + "a"*64) for n in names}
        url = "https://github.com/abxian/shenxianyun/releases/download/v1.2.3/" + names[0]
        platforms = "win64 windows-x86_64 darwin-aarch64 darwin darwin-intel darwin-x86_64"
        self.update = dict(version="1.2.3", platforms={p: dict(url=url, signature="test") for p in platforms.split()})

    def plan(self, assets):
        return sync["build_plan"](tag="v1.2.3", release_assets=assets, update_data=self.update,
                                  public_base="https://example.org/sxy", staging=Path("."))

    def test_both_required_and_updater_stays_standard(self):
        files, update, needed = self.plan(self.assets)
        aliases = {str(f.relative_target): f.source_asset for f in files}
        for arch, alias in sync["WEBVIEW"].items():
            name = f"Clash.Verge_1.2.3_{arch}_fixed_webview2-setup.exe"
            self.assertEqual(aliases[alias], name)
            self.assertTrue({name, name + ".sig"} <= needed)
            for missing in (name, name + ".sig"):
                with self.assertRaises(sync["SyncError"]):
                    self.plan({k:v for k,v in self.assets.items() if k != missing})
        self.assertNotIn("webview", json.dumps(update))

    def test_fixed_plan_is_separate(self):
        tag = "v1.2.3"
        channels = {}
        for arch, key in (("x64", "windows-x86_64"), ("arm64", "windows-aarch64")):
            name = f"Clash.Verge_1.2.3_{arch}_fixed_webview2-setup.exe"
            channels[key] = dict(url=f"https://github.com/abxian/shenxianyun/releases/download/{tag}/{name}",
                                 signature="fixture")
        def plan():
            return sync["fixed_plan"](tag, self.assets, dict(version="1.2.3", platforms=channels),
                                      "https://example.org/sxy", Path("."))
        files, output = plan()
        self.assertEqual(len(files), 4)
        for value in output["platforms"].values():
            self.assertIn("/sxy/updater/v1.2.3-", value["url"])
        channels["windows-x86_64"] = channels["windows-aarch64"]
        with self.assertRaises(sync["SyncError"]):
            plan()

    def test_pinned_key(self):
        config = json.loads((HERE.parent / "src-tauri/tauri.conf.json").read_text())
        self.assertEqual(base64.b64decode(config["plugins"]["updater"]["pubkey"]).splitlines()[1].decode(),
                         sync["TAURI_KEY"])


if __name__ == "__main__":
    unittest.main()
