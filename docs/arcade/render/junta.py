# junta.py OUT IN...: contact sheet, side by side
import sys
from PIL import Image
a=[Image.open(f).convert('RGB') for f in sys.argv[2:]]
h=max(i.height for i in a);c=Image.new('RGB',(sum(i.width for i in a)+12*len(a),h),(90,90,90));x=0
for i in a: c.paste(i,(x,0)); x+=i.width+12
c.save(sys.argv[1])
