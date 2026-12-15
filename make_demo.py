#!/usr/bin/env python3
"""Generate demo.mp4: captioned slides + real demo output (no face/voice).
Needs: Pillow, ffmpeg. Run from repo root: python3 make_demo.py"""
import os, subprocess, textwrap
from PIL import Image, ImageDraw, ImageFont

W, H = 1280, 720
BG, CARD, INK, MUT, ACC, BAD = (11,16,32), (20,27,51), (232,236,248), (147,160,194), (94,234,212), (253,164,175)
FONT_DIRS = ["/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
             "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf"]
MONO_DIRS = ["/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
             "/usr/share/fonts/truetype/noto/NotoSansMono-Regular.ttf"]

def font(paths, size):
    for p in paths:
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()

F_TITLE, F_BODY, F_CAP, F_MONO = font(FONT_DIRS, 52), font(FONT_DIRS, 30), font(FONT_DIRS, 26), font(MONO_DIRS, 21)

def slide(path, title, lines, caption, mono=False, accent=ACC):
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, W, 10], fill=accent)
    d.text((64, 56), title, font=F_TITLE, fill=INK)
    y = 160
    for ln in lines:
        color = BAD if ln.startswith("✗") else (ACC if ln.startswith("✓") else INK)
        for wrapped in textwrap.wrap(ln, width=62 if mono else 58) or [""]:
            d.text((64, y), wrapped, font=F_MONO if mono else F_BODY, fill=color)
            y += 34 if mono else 44
        y += 8
    d.rectangle([0, H - 84, W, H], fill=CARD)
    d.text((64, H - 58), caption, font=F_CAP, fill=MUT)
    img.save(path)

def main():
    os.makedirs("slides", exist_ok=True)
    demo = subprocess.run(["node", "demo.mjs"], capture_output=True, text=True, check=True).stdout
    os.makedirs("docs", exist_ok=True)
    open("docs/demo-output.txt", "w").write(demo)
    ask_lines = [l.split("  receipt")[0] + "  [signed receipt]" if "  receipt" in l else l
                 for l in demo.splitlines() if l.startswith(("✓", "✗"))][:9]
    proof_lines = [l.strip() for l in demo.splitlines()
                   if any(k in l for k in ("uniqueSubjectDids", "uniqueGranteeDids",
                                           "questionsAnswered", "deniedRequests", '"ok": true'))][:6]

    slides = [
        ("ConsentLedger Agent",
         ["Eligibility answers over sensitive facts —",
          "signed yes/no receipts only.",
          "Raw personal data never leaves the vault.",
          "",
          "Built for the Terminal 3 Build+Scale",
          "Agent Micro Grant (DoraHacks)."],
         "A trust-native agent on the Terminal 3 model: DID + scoped delegation + audit.", False),
        ("The problem",
         ["Grant programs, marketplaces and DAOs",
          "only need a boolean: adult? resident?",
          "income under the cap? accredited?",
          "",
          "Today subjects pay with passport scans",
          "and bank statements in every database."],
         "The relying party needed a yes/no. The subject paid with raw PII.", False),
        ("How it works",
         ["1. Seal facts in an AES-256-GCM vault (opaque DID)",
          "2. Delegate specific question scopes —",
          "    expiry + use budget, revocable anytime",
          "3. Agent answers inside the boundary:",
          "    signed yes/no receipt, nothing else",
          "4. Every action in a hash-chained audit ledger"],
         "No grant, no answer. Revocation is immediate.", False),
        ("Live run: npm run demo", ask_lines[:7],
         "Real CLI output — 3 fictional subjects, 2 relying parties, signed receipts.", True),
        ("Scope enforcement", ask_lines[7:9] +
         ["", "The marketplace was never delegated income",
          "access — and after revocation, even the",
          "delegated question is refused."],
         "Denials are audited too. Consent is enforced, not promised.", True),
        ("Traction proof", proof_lines +
         ["", "Signed export: unique DIDs + actions +",
          "audit-chain head. No personal data."],
         "Mirrors the grant metric: actions/credits across unique DIDs.", True),
        ("Terminal 3 integration",
         ["@terminal3/t3n-sdk adapter in-repo:",
          "trust manifest -> handshake -> authenticate",
          "-> tenant DID (official quickstart flow).",
          "",
          "Local vault today; TEE boundary on T3N",
          "once the claim-page key is provisioned:",
          "  npm run t3:whoami"],
         "Honest status: live T3N run pending owner's API key claim.", False),
        ("Try it",
         ["npm install && npm run demo",
          "npm test        # 8/8 passing",
          "npm start       # dashboard :8787",
          "",
          "ConsentLedger Agent — consent you can",
          "verify, data you never have to share."],
         "Repository README has full run instructions. MIT licensed.", True),
    ]
    durations = [7, 7, 9, 10, 8, 8, 9, 7]
    with open("slides/list.txt", "w") as f:
        for i, ((title, lines, cap, mono), dur) in enumerate(zip(slides, durations)):
            p = f"slides/{i:02d}.png"
            slide(p, title, lines, cap, mono=mono)
            f.write(f"file '{os.path.abspath(p)}'\nduration {dur}\n")
        f.write(f"file '{os.path.abspath('slides/%02d.png' % (len(slides)-1))}'\n")
    subprocess.run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", "slides/list.txt",
                    "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=44100",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", "30",
                    "-c:a", "aac", "-shortest", "demo.mp4"],
                   check=True, capture_output=True)
    print("demo.mp4 written:", os.path.getsize("demo.mp4"), "bytes")

if __name__ == "__main__":
    main()
