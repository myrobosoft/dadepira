# makes tests/fixtures/colors.pptx (needs python-pptx)
from pptx import Presentation
from pptx.util import Inches
from pptx.dml.color import RGBColor
from pptx.enum.dml import MSO_THEME_COLOR

p = Presentation()
p.slide_width, p.slide_height = Inches(13.333), Inches(7.5)
def box(s, y, text):
    r = s.shapes.add_textbox(Inches(1), Inches(y), Inches(8), Inches(1)).text_frame.paragraphs[0].add_run()
    r.text = text
    return r
s = p.slides.add_slide(p.slide_layouts[6])
box(s, 1, 'plain')
box(s, 2, 'red').font.color.rgb = RGBColor(0xC0, 0, 0)
box(s, 3, 'accent').font.color.theme_color = MSO_THEME_COLOR.ACCENT_1
c = box(s, 4, 'soft').font.color
c.theme_color = MSO_THEME_COLOR.TEXT_1
c.brightness = 0.5
s = p.slides.add_slide(p.slide_layouts[6])
s.background.fill.solid()
s.background.fill.fore_color.rgb = RGBColor(0x10, 0x20, 0x30)
box(s, 1, 'white').font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
box(s, 2, 'black').font.color.rgb = RGBColor(0, 0, 0)
s = p.slides.add_slide(p.slide_layouts[6])
box(s, 1, 'ghost').font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
p.save(__file__.replace('make_colors.py', 'colors.pptx'))
