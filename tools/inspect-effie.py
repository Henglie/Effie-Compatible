"""Read public UI color constants from a local Effie PE; never executes or modifies it.

Usage: python -I tools/inspect-effie.py <effie.exe> <new report.json>
Requires pefile and capstone in the chosen Python environment.
"""
import hashlib
import json
from pathlib import Path
import re
import struct
import sys

import capstone
import pefile

source, output = map(Path, sys.argv[1:])
pe = pefile.PE(str(source))
data = source.read_bytes()
base = pe.OPTIONAL_HEADER.ImageBase
md = capstone.Cs(capstone.CS_ARCH_X86, capstone.CS_MODE_32)
md.detail = True


def va(offset):
    return base + pe.get_rva_from_offset(offset)


def offset(address):
    return pe.get_offset_from_rva(address - base)


def word(pos):
    return struct.unpack_from('<I', data, pos)[0]


classes = {}
for match in re.finditer(rb'TwmColor(?:Light|Dark|SolarizedLight|SolarizedDark|SummerRain|Dracula|AyuLight|AyuDark|DeepSea|Nord)', data):
    name = match.group().decode('ascii')
    if data[match.start() - 1] != len(name):
        continue
    pointer = struct.pack('<I', va(match.start() - 1))
    for ref in re.finditer(re.escape(pointer), data):
        vmt = ref.start() + 56
        if word(vmt - 88) == va(vmt):
            classes[name] = vmt

fields = {}
for match in re.finditer(rb'editor_[a-z_]+', data):
    name = match.group().decode('ascii')
    if data[match.start() - 1] != len(name) or name == 'editor_enabled':
        continue
    address = word(match.start() - 5)
    if not base < address < base + pe.OPTIONAL_HEADER.SizeOfImage:
        continue
    instructions = list(md.disasm(pe.get_data(address - base, 80), address))
    slots = [i.operands[0].mem.disp for i in instructions if i.mnemonic == 'call'
             and i.operands[0].type == capstone.x86.X86_OP_MEM
             and i.operands[0].mem.base == capstone.x86.X86_REG_EDX]
    if slots:
        fields[name] = {'wrapper': hex(address), 'slot': slots[0]}


def resolve(address, vmt, seen):
    if address in seen:
        raise ValueError('Cyclic color alias')
    seen = seen | {address}
    instructions = list(md.disasm(pe.get_data(address - base, 20), address))
    first = instructions[0]
    if first.mnemonic == 'mov' and first.op_str.startswith('eax, ') and first.operands[1].type == capstone.x86.X86_OP_IMM:
        return first.operands[1].imm & 0xffffffff
    if first.mnemonic == 'xor' and first.op_str == 'eax, eax':
        return 0
    if first.mnemonic == 'mov' and first.op_str == 'edx, dword ptr [eax]' and instructions[1].mnemonic == 'call':
        operand = instructions[1].operands[0]
        if operand.type == capstone.x86.X86_OP_MEM and operand.mem.base == capstone.x86.X86_REG_EDX:
            return resolve(word(vmt + operand.mem.disp), vmt, seen)
    if first.mnemonic == 'call' and first.operands[0].type == capstone.x86.X86_OP_IMM:
        return resolve(first.operands[0].imm, vmt, seen)
    raise ValueError(f'Unsupported color getter at {address:x}')


def color(vmt, slot):
    address = word(vmt + slot)
    value = resolve(address, vmt, set())
    if value > 0xffffff:
        raise ValueError(f'Non-RGB color constant at {address:x}: {value:x}')
    return {'getter': hex(address), 'bgr': hex(value), 'css': f'#{value & 255:02x}{(value >> 8) & 255:02x}{(value >> 16) & 255:02x}'}


report = {
    'sha256': hashlib.sha256(data).hexdigest(),
    'file_version': '.'.join(map(str, [pe.VS_FIXEDFILEINFO[0].FileVersionMS >> 16, pe.VS_FIXEDFILEINFO[0].FileVersionMS & 65535, pe.VS_FIXEDFILEINFO[0].FileVersionLS >> 16, pe.VS_FIXEDFILEINFO[0].FileVersionLS & 65535])),
    'method_fields': fields,
    'themes': {name: {field: color(vmt, info['slot']) for field, info in fields.items()} for name, vmt in classes.items()}
}
with output.open('x', encoding='utf-8') as file:
    json.dump(report, file, ensure_ascii=False, indent=2)
print(json.dumps({'file_version': report['file_version'], 'sha256': report['sha256'], 'fields': len(fields), 'themes': list(classes), 'report': str(output)}, ensure_ascii=False))
for name, colors in report['themes'].items():
    print(name, {k: v.get('css', 'UNRESOLVED') for k, v in colors.items() if k in ('editor_background', 'editor_text', 'editor_flag', 'editor_bold_text', 'editor_italic_text', 'editor_delete_text', 'editor_comment_text', 'editor_marked_text', 'editor_marked_background')})
