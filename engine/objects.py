"""PDF display-object geometry and content-stream transformations.

The MuPDF display list supplies real bounds for each parsed operator interval.
Temporary marker paths tag intervals on a scratch copy of the page, never the
saved file. Edits rewrite PDF operators, retaining vector data and resources.
"""
from __future__ import annotations

import math
import os
import re
import unicodedata
from dataclasses import dataclass
from pathlib import Path

import pikepdf as pk
import pymupdf as pdf

if __package__:
    from .editing import FONTS, bounded, color, region, write_text
else:
    from editing import FONTS, bounded, color, region, write_text


PATH = set("m l c v y h re".split())
PAINT = set("S s f F f* B B* b b* n".split())
TEXT = {"TJ", "Tj", '"', "'"}
BASE_FONTS = {
    "Helvetica": ("helv","hebo","heit","hebi"),
    "Times": ("tiro","tibo","tiit","tibi"),
    "Courier": ("cour","cobo","coit","cobi"),
}
MARKER = b"q 0.91463 0.32176 0.64379 rg 0 0 1.2611 2.3877 re f Q\n"


@dataclass
class Piece:
    start: int
    end: int
    kind: str
    ctm: pdf.Matrix
    group: int
    # A standalone graphics-state block can change stacking position.
    scope: tuple | None = None


def _scan(ops, matrix):
    stack, pieces, groups = [], [], []
    start = None
    clipped = False
    scope = None
    base_state = True
    for i, op in enumerate(ops):
        name = str(op.operator)
        if name == 'q':
            if not stack and base_state and not groups:
                scope = (i, len(pieces))
            stack.append(matrix)
        elif name == 'Q':
            if not stack:
                raise ValueError("This page uses unbalanced graphics states.")
            matrix = stack.pop()
            if not stack and scope:
                first, n = scope
                if len(pieces) == n+1:
                    piece = pieces[-1]
                    # Do not move marked content or additional painted graphics.
                    remainder = ops[first+1:piece.start] + ops[piece.end+1:i]
                    if all(str(o.operator) in {"cm","rg","RG","g","G","k","K","gs","w","J","j","d","M","EMC"}
                           or (str(o.operator)=="BDC" and str(o.operands[0])=="/AurexGroup") for o in remainder):
                        piece.scope = (first,i)
                scope = None
        elif name == 'cm':
            matrix = pdf.Matrix(*map(float,op.operands)) * matrix
        elif name in ('BDC','BMC'):
            group = 0
            if name == 'BDC' and str(op.operands[0])=='/AurexGroup' and isinstance(op.operands[1],pk.Dictionary):
                group = int(op.operands[1].get('/Group',0))
            groups.append(group)
        elif name == 'EMC':
            if groups:
                groups.pop()
        if not stack and name not in {'q','Q','BDC','BMC','EMC'}:
            base_state = False
        if start is None:
            if name in PATH or name in ('BT','Do'):
                start,local,clipped=i,matrix,False
                kind='Text' if name=='BT' else 'Resource' if name=='Do' else 'Vector'
        elif name in {'W','W*','cm','q','Q','Do','BT'} or (name=='Tr' and int(op.operands[0])>=4):
            clipped = True
        if start is not None and (name in PAINT or name in {'ET','Do'}):
            if not clipped and name!='n' and abs(local.a*local.d-local.b*local.c)>1e-8:
                pieces.append(Piece(start,i,kind,local,groups[-1] if groups else 0))
            start=None
    if stack:
        raise ValueError("Unbalanced page graphics. Edit individual text spans instead.")
    return pieces, base_state


def _stream(doc, page, data):
    ref = doc.get_new_xref()
    doc.update_object(ref, "<<>>")
    doc.update_stream(ref, data)
    page.set_contents(ref)


def _paragraph(traces):
    # A single BT/ET may contain several lines or runs.
    lines, previous = [], None
    for item in traces:
        if item['type'] not in (0,1) or not item['chars']:
            continue
        chars = []
        prev_y = None
        for code, _, (_,y), _ in item["chars"]:
            if prev_y is not None and abs(y-prev_y) > item["size"]*.5 and abs(item["dir"][1])<.01:
                chars.append('\n')
            chars.append(chr(code) if 0<=code<=0x10ffff else "\ufffd")
            prev_y = y
        text = "".join(chars)
        r = pdf.Rect(item['bbox'])
        if previous is not None and abs(previous.y1-r.y1)<item['size']*.4:
            if r.x0-previous.x1 > item['size']*.15:
                lines[-1]+=' '
            lines[-1]+=text
        else:
            lines.append(text)
        previous=r
    sample=max(traces,key=lambda item:len(item['chars']))
    rgb=sample['color']
    if len(rgb)==1:
        rgb=rgb*3
    if len(rgb)!=3:
        rgb=(0,0,0)
    raw=unicodedata.normalize("NFKC",'\n'.join(lines))
    return dict(text=raw, font=sample['font'],rtl=bool(sample.get("bidi_lvl",0)%2),
                size=round(sample['size'],2),bold=bool(sample['flags']&16),
                italic=bool(sample['flags']&2), color='#'+''.join(f'{round(x*255):02x}' for x in rgb))


def _discover(page, pieces, ops):
    if not pieces:
        return {}
    # Use a copy so inspection cannot accidentally persist instrumentation.
    data=[]
    last=0
    for piece in pieces:
        data.extend([pk.unparse_content_stream(ops[last:piece.start]),MARKER,
                     pk.unparse_content_stream(ops[piece.start:piece.end+1]),MARKER])
        last=piece.end+1
    data.append(pk.unparse_content_stream(ops[last:]))
    with pdf.open() as scratch:
        scratch.insert_pdf(page.parent,from_page=page.number,to_page=page.number,links=False,annots=False,widgets=False)
        copy=scratch[0]
        _stream(scratch,copy,b'\n'.join(data))
        drawings=copy.get_drawings()
        marks=[item['seqno'] for item in drawings if tuple(round(x,5) for x in item.get('fill') or ()) == (.91463,.32176,.64379)]
        if len(marks)!=len(pieces)*2:
            raise ValueError("The page uses unsupported clipping, layers or color spaces. Try Edit PDF.")
        log=copy.get_bboxlog()
        traces={}
        for trace in copy.get_texttrace():
            traces.setdefault(trace['seqno'],[]).append(trace)
        paths={item['seqno']:item['rect'] for item in drawings}
    entries={}
    for i,piece in enumerate(pieces):
        indices=range(marks[i*2]+1,marks[i*2+1])
        kinds={log[j][0] for j in indices}
        if not kinds or 'ignore-text' in kinds:
            continue
        kind=piece.kind
        if kind=='Resource':
            kind='Image' if kinds=={'fill-image'} else 'Text' if all(k.endswith('-text') for k in kinds) else 'Graphic'
        rect=pdf.Rect()
        spans=[]
        for j in indices:
            if kind=='Text' and j in traces:
                for trace in traces[j]:
                    spans.append(trace)
                    rect |= pdf.Rect(trace['bbox'])
            else:
                r=pdf.Rect(paths.get(j,log[j][1]))
                if r.width<1:
                    r.x0-=.5
                    r.x1+=.5
                if r.height<1:
                    r.y0-=.5
                    r.y1+=.5
                rect |= r
        if rect.is_empty or rect.is_infinite or not rect.intersects(page.rect):
            continue
        if kind=='Text' and not spans:
            continue
        entry=dict(id=i,kind=kind,rect=list(rect),group=piece.group,stack=bool(piece.scope))
        if spans:
            entry.update(_paragraph(spans))
        entries[i]=entry
    return entries


def _cm(matrix):
    return (' '.join(f'{v:.10f}'.rstrip('0').rstrip('.') for v in matrix)+' cm').encode()


def _matrix(source,target,ctm):
    sx=target.width/source.width
    sy=target.height/source.height
    change=pdf.Matrix(sx,0,0,sy,target.x0-sx*source.x0,target.y0-sy*source.y0)
    return ctm*change*~ctm


def _removed(ops):
    # Preserve the enclosing graphics state but omit all ink from this block.
    output=[]
    for op in ops:
        name=str(op.operator)
        if name=='"':
            # The quote operator also changes word and character spacing.
            for value,opname in zip(op.operands,("Tw","Tc")):
                output.append(pk.ContentStreamInstruction([value],pk.Operator(opname)))
        if name in PATH or name in PAINT or name in TEXT or name=='Do':
            continue
        output.append(op)
    return pk.unparse_content_stream(output)


def _tracked_text(page, rect, text, style, tracking, gap):
    """Lay out simple scripts with explicit advances, preserving editable glyphs."""
    family = style.get("font", "Arial")
    face = int(bool(style.get('bold')))+2*int(bool(style.get('italic')))
    if family in BASE_FONTS:
        font = pdf.Font(fontname=BASE_FONTS[family][face])
    else:
        if family not in FONTS:
            raise ValueError("Choose a local substitute font.")
        stem = FONTS[family][face]
        fontfile = Path(os.environ.get("WINDIR","C:/Windows")) / "Fonts" / (stem+".ttf")
        if not fontfile.is_file():
            raise ValueError("The chosen font is unavailable.")
        font = pdf.Font(fontfile=str(fontfile))
    text = unicodedata.normalize("NFC",text.replace("\r\n","\n").replace("\r","\n"))
    text = text.replace("\t","    ")
    if any((ord(c)>0x052f and not (0x2000<=ord(c)<=0x206f or c=='€'))
           or unicodedata.combining(c) or not font.has_glyph(ord(c)) for c in set(text)-{"\n"}):
        raise ValueError("This text needs complex shaping or another font. Choose Arial or another compatible Windows font and set character spacing to zero.")
    align = style.get("align","left")
    size = bounded(style.get("size",12),1,1000)
    leading = bounded(style.get("lineHeight",1.15),.8,4)
    ink = color(style.get("color","#141b29"))
    advances = {c:font.text_length(c,fontsize=size) for c in set(text)-{"\n"}}
    # Texttrace returns em-sized boxes. Normalize design metrics to one em
    # so retyping the same line at its original size keeps its baseline.
    ascent = size*font.ascender/(font.ascender-font.descender)
    depth = size-ascent
    if min(advances.values())+tracking <= 0:
        raise ValueError("Choose wider character spacing.")

    def layout(factor):
        # Width in design units. Spaces between words are retained, except
        # those which coincide with a wrap point.
        width = rect.width/factor
        y = ascent
        lines = []
        for para in text.split("\n"):
            line,extent = "",0
            for token in re.findall(r" +|[^ ]+",para):
                length = sum(advances[c]+tracking for c in token)
                if token.strip() and line and extent+length-tracking>width:
                    trimmed = line.rstrip()
                    if trimmed:
                        w = extent-(len(line)-len(trimmed))*(advances[" "]+tracking)-tracking
                        lines.append((trimmed,w,y,False))
                        y += size*leading
                    line,extent = "",0
                line += token
                extent += length
            lines.append((line,max(0,extent-tracking),y,True))
            y += size*leading + gap
        if lines[-1][2]+depth > rect.height/factor+.001 or max(l[1] for l in lines)>width+.001:
            return None
        return lines

    factor = 1.0
    lines = layout(factor)
    if not lines:
        low,high = .1,1
        for _ in range(12):
            mid = (low+high)*.5
            if layout(mid):
                low=mid
            else:
                high=mid
        factor,lines = low,layout(low)
        if not lines:
            raise ValueError("Text does not fit. Select a larger area or reduce the font size.")
    doc = page.parent
    first = doc.xref_length()
    if style.get("background"):
        page.draw_rect(rect,fill=color(style["background"]),color=None)
    writer = pdf.TextWriter(page.rect)
    decorations = []
    for line,width,y,last in lines:
        if not line:
            continue
        y = rect.y0+y*factor
        width *= factor
        x = rect.x0+(rect.width-width)*{"left":0,"center":.5,"right":1,"justify":0}[align]
        if align=="justify" and not last and " " in line:
            extra = (rect.width-width)/line.count(" ")
            pos = x
            for token in re.findall(r"[^ ]+ *| +",line):
                writer.append((pos,y),token,font=font,fontsize=size*factor)
                pos += factor*sum(advances[c]+tracking for c in token)+extra*token.count(" ")
            width = rect.width
        else:
            writer.append((x,y),line,font=font,fontsize=size*factor)
        for key,offset in (("underline",.09),("strike",-.3)):
            if style.get(key):
                line_y = y+offset*size*factor
                decorations.append(((x,line_y),(x+width,line_y)))
    writer.write_text(page,color=ink)
    # Apply Tc only in the newly generated text stream. Since text state
    # persists through ET, keep the change within its q/Q pair.
    ref = page.get_contents()[-1]
    stream = doc.xref_stream(ref)
    if b"BT\n" not in stream or not stream.strip().startswith(b"q"):
        raise ValueError("The text writer could not set character spacing.")
    doc.update_stream(ref,stream.replace(b"BT\n",f"BT\n{tracking*factor:.6f} Tc\n".encode(),1))
    for a,b in decorations:
        page.draw_line(a,b,color=ink,width=size*factor*.055)
    # Match editing.write_text's UTF-16 normalization for Windows fonts.
    for ref,*_ in page.get_fonts():
        if ref < first:
            continue
        typ,pointer=doc.xref_get_key(ref,"ToUnicode")
        if typ=="xref" and (cmap:=int(pointer.split()[0]))>=first:
            raw=doc.xref_stream(cmap)
            fixed=re.sub(rb"<([A-Fa-f0-9]{5,6})>(?=\r?\n)",
                         lambda m:b"<"+chr(int(m[1],16)).encode("utf-16-be").hex().encode()+b">",raw)
            if fixed!=raw:
                doc.update_stream(cmap,fixed)
    return factor


def _write_paragraph(page,target,text,style):
    spacing = bounded(style.get('spacing') or 0,-10,100)
    gap = bounded(style.get('paragraphGap') or 0,0,500)
    if spacing or style.get("font") in BASE_FONTS:
        if style.get("superscript") or style.get("subscript"):
            raise ValueError("For superscript and subscript, use a Windows font and set character spacing to zero.")
        return _tracked_text(page,target,text,style,spacing,gap)
    return write_text(page,target,text,style)


def _apply(page, pieces, ops, entries, changes, clean_end):
    if not changes:
        raise ValueError("Choose objects to change first.")
    replacements={}
    texts=[]
    for change in changes:
        i=int(change['id'])
        if i not in entries or i in replacements:
            raise ValueError("Select the objects again after changing the page.")
        replacements[i]=change
    result,front,back=[],[],[]
    last=0
    for i,piece in enumerate(pieces):
        if i not in replacements:
            continue
        update=replacements[i]
        info=entries[i]
        source=pdf.Rect(info['rect'])
        # Keep partially clipped objects at their exact size on group/stack.
        target=source if 'rect' not in update else region(page,update['rect'])
        matrix=_matrix(source,target,piece.ctm)
        if not all(math.isfinite(x) for x in matrix):
            raise ValueError("Invalid transformation.")
        start,end=piece.start,piece.end
        content=ops[start:end+1]
        duplicate=update.get('duplicate')
        deleted=update.get('delete')
        style=update.get('style')
        order=update.get('stack')
        group=int(bounded(update.get('group',info['group']),0,2**30))
        body=pk.unparse_content_stream(content)
        if deleted or style is not None:
            transformed=body if duplicate else _removed(content)
            if style is not None and not deleted:
                if info['kind']!='Text':
                    raise ValueError("Only a text object can be reflowed.")
                texts.append((target,style))
        else:
            transformed=body if source==target else b'\n'.join([_cm(matrix),body,_cm(~matrix)])
            if group!=piece.group:
                transformed=b'/AurexGroup << /Group %d >> BDC\n'%group+transformed+b'\nEMC'
            if duplicate and not piece.scope:
                transformed=b'q\n'+transformed+b'\nQ\n'+body
        if order and (not piece.scope or style is not None or deleted):
            raise ValueError("Stack order requires a standalone graphics block.")
        if order or (duplicate and piece.scope and not deleted and style is None):
            a,b=piece.scope
            moved=[pk.unparse_content_stream(ops[a:start]),transformed,pk.unparse_content_stream(ops[end+1:b+1])]
            transformed=pk.unparse_content_stream(ops[a:b+1]) if duplicate else b''
            if order:
                (back if order=='back' else front).extend(moved)
            else:
                transformed=b'\n'.join([transformed]+moved)
            start,end=a,b
        result.extend([pk.unparse_content_stream(ops[last:start]),transformed])
        last=end+1
    result.append(pk.unparse_content_stream(ops[last:]))
    if front and not clean_end:
        result=[b'q']+result+[b'Q']
    _stream(page.parent,page,b'\n'.join(back+result+front))
    factors=[]
    for target,style in texts:
        text=style.get('text','')
        if not text.strip():
            raise ValueError("Use Delete to remove a paragraph.")
        factors.append(_write_paragraph(page,target,text,style))
    return {'changed':len(changes),'minScale':min(factors,default=1)}


def objects(doc, q):
    page=doc[int(q['page'])]
    rotation=page.rotation
    try:
        if rotation:
            page.set_rotation(0)
        with pk.new() as parser:
            ops=pk.parse_content_stream(parser.make_stream(page.read_contents()))
            if any(str(op.operator)=='INLINE IMAGE' for op in ops):
                raise ValueError("This page has inline images. Use individual editing tools.")
            pieces,clean_end=_scan(ops,page.transformation_matrix)
            entries=_discover(page,pieces,ops)
            if q['action']=='inspectObjects':
                return dict(items=list(entries.values()),width=page.rect.width,height=page.rect.height)
            return _apply(page,pieces,ops,entries,q['changes'],clean_end)
    finally:
        if rotation:
            page.set_rotation(rotation)
