import json,xml.etree.ElementTree as E
from pathlib import Path
p=Path(__file__).parent;r=E.parse(p/'map.osm').getroot(); j=json.loads((p/'export.geojson').read_text()); nodes={(round(float(n.get('lon')),7),round(float(n.get('lat')),7)):n.get('id') for n in r.findall('node')}; ways={w.get('id'):w for w in r.findall('way')}; seq=-1
for f in j['features']:
 t=f['properties']; pts=f['geometry']['coordinates']; wid=f['id'].split('/')[-1]
 if wid in ways: r.remove(ways[wid])
 w=E.SubElement(r,'way',id=wid)
 for lon,lat in pts:
  key=(round(lon,7),round(lat,7))
  if key not in nodes:
   nodes[key]=str(seq);seq-=1;E.SubElement(r,'node',id=nodes[key],lon=str(lon),lat=str(lat))
  E.SubElement(w,'nd',ref=nodes[key])
 for k,v in t.items():
  if not k.startswith('@'): E.SubElement(w,'tag',k=k,v=str(v))
b=r.find('bounds'); pts=[q for f in j['features'] for q in f['geometry']['coordinates']]; b.set('minlon',str(min(float(b.get('minlon')),min(x for x,y in pts))));b.set('maxlon',str(max(float(b.get('maxlon')),max(x for x,y in pts))));b.set('minlat',str(min(float(b.get('minlat')),min(y for x,y in pts))));b.set('maxlat',str(max(float(b.get('maxlat')),max(y for x,y in pts))));E.ElementTree(r).write(p/'merged-map.osm')
