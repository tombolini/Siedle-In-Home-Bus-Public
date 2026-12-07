#!/usr/bin/env python3
"""Packs the enclosure STLs into 3MF files for the slicer.

The lid is one object made of two parts (lid body and logo inlay), so the logo can get its own
filament in Orca/Anycubic/Bambu/PrusaSlicer. Usage: make_3mf.py <stl dir> <3mf dir>
"""
import struct
import sys
import zipfile

def read_stl(path):
    data = open(path, 'rb').read()
    tris = []
    if data[:5] == b'solid' and b'facet' in data[:300]:
        import re
        v = [tuple(map(float, m)) for m in re.findall(rb'vertex\s+(\S+)\s+(\S+)\s+(\S+)', data)]
        tris = [v[i:i + 3] for i in range(0, len(v), 3)]
    else:
        n = struct.unpack('<I', data[80:84])[0]
        for i in range(n):
            f = struct.unpack('<12f', data[84 + i * 50:84 + i * 50 + 48])
            tris.append((f[3:6], f[6:9], f[9:12]))
    verts, index, faces = [], {}, []
    for t in tris:
        ids = []
        for p in t:
            key = tuple(round(c, 5) for c in p)
            if key not in index:
                index[key] = len(verts)
                verts.append(key)
            ids.append(index[key])
        if len(set(ids)) == 3:
            faces.append(ids)
    return verts, faces

def mesh_object(oid, name, mesh, dx=0.0):
    verts, faces = mesh
    out = [f'<object id="{oid}" name="{name}" type="model"><mesh><vertices>']
    out += [f'<vertex x="{x + dx:.5f}" y="{y:.5f}" z="{z:.5f}"/>' for x, y, z in verts]
    out.append('</vertices><triangles>')
    out += [f'<triangle v1="{a}" v2="{b}" v3="{c}"/>' for a, b, c in faces]
    out.append('</triangles></mesh></object>')
    return ''.join(out)

def write_3mf(path, objects, items):
    model = ('<?xml version="1.0" encoding="UTF-8"?>'
             '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">'
             '<metadata name="Title">Siedle carrier c2 Gehaeuse</metadata><resources>'
             + ''.join(objects) + '</resources><build>'
             + ''.join(f'<item objectid="{i}"/>' for i in items) + '</build></model>')
    ct = ('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
          '<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>')
    rels = ('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>')
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml', ct)
        z.writestr('_rels/.rels', rels)
        z.writestr('3D/3dmodel.model', model)

def lid_objects(lid, logo, first_id, dx=0.0):
    a, b, c = first_id, first_id + 1, first_id + 2
    return [mesh_object(a, 'Deckel', lid, dx), mesh_object(b, 'Logo', logo, dx),
            f'<object id="{c}" name="Deckel mit Logo" type="model"><components>'
            f'<component objectid="{a}"/><component objectid="{b}"/></components></object>'], c

def main(stl_dir, out_dir):
    base = read_stl(f'{stl_dir}/siedle-gehaeuse-unterteil.stl')
    lid = read_stl(f'{stl_dir}/siedle-gehaeuse-deckel.stl')
    logo = read_stl(f'{stl_dir}/siedle-gehaeuse-logo.stl')
    width = max(v[0] for v in base[0]) - min(v[0] for v in base[0])
    objs, lid_id = lid_objects(lid, logo, 1)
    write_3mf(f'{out_dir}/siedle-gehaeuse-deckel.3mf', objs, [lid_id])
    write_3mf(f'{out_dir}/siedle-gehaeuse-unterteil.3mf', [mesh_object(1, 'Unterteil', base)], [1])
    objs, lid_id = lid_objects(lid, logo, 2, dx=width + 8)
    write_3mf(f'{out_dir}/siedle-gehaeuse-beide-teile.3mf', [mesh_object(1, 'Unterteil', base)] + objs, [1, lid_id])

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
