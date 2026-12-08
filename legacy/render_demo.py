"""Optional PNG rendering of the actual CLI output. Run the simulator first."""
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont

root=Path(__file__).parent
lines=(root/"demo_run.txt").read_text().splitlines()
image=Image.new("RGB",(1250,190+len(lines)*31),"#132338")
d=ImageDraw.Draw(image)
d.rectangle((0,0,1250,106),fill="#203b56")
for x,col in ((36,"#f27c84"),(58,"#efc96e"),(80,"#77c9a4")): d.ellipse((x,22,x+12,34),fill=col)
font_dir="/usr/share/fonts/truetype/dejavu/"
try:
    title=ImageFont.truetype(font_dir+"DejaVuSans-Bold.ttf",32)
    mono=ImageFont.truetype(font_dir+"DejaVuSansMono.ttf",21)
except OSError:
    title=mono=ImageFont.load_default()
d.text((34,52),"Intent Verification | Recorded Demo Run",font=title,fill="white")
d.text((34,123),"python risk_engine_simulation.py --json-output demo_results.json",font=mono,fill="#8be0c7")
for i,line in enumerate(lines):
    color="#cfdfed" if line.startswith("  ") else "white"
    if line.startswith("Scenario checks:"): color="#96e7c0"
    d.text((34,165+i*31),line,font=mono,fill=color)
(root/"screenshots").mkdir(exist_ok=True)
image.save(root/"screenshots"/"demo-results.png")
