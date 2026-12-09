import json
from pathlib import Path
from shapely.geometry import Polygon
D=Path('dist');p=D/'osm-data.js';g=json.loads(p.read_text().split('=',1)[1].strip().rstrip(';'))
raw=[[(475,589),(640,652),(667,704),(663,731),(445,673)],[(414,433),(448,449),(493,445),(509,453),(528,437),(693,543),(640,652),(475,589),(384,541),(393,492)],[(693,543),(812,594),(771,759),(663,731),(667,704),(640,652)],[(812,594),(889,620),(914,643),(908,670),(909,726),(888,739),(885,791),(771,759)],[(889,620),(913,591),(1024,639),(1031,650),(942,890),(922,915),(888,916),(840,902),(826,870),(813,861),(817,850),(858,854),(873,873),(862,837),(842,820),(826,823),(825,786),(840,778),(885,791),(888,739),(909,726),(908,670),(914,643)]]
poly=Polygon(g['boundary']); zones=[]
for pts in raw:
 z=Polygon([((x-635)*.20,(y-650)*.22) for x,y in pts]).buffer(0).intersection(poly)
 if z.geom_type!='Polygon':z=max(z.geoms,key=lambda a:a.area)
 zones.append(z);print(z.area,z.bounds)
g['zones']=[list(z.exterior.coords) for z in zones];p.write_text('const osmData='+json.dumps(g,separators=(',',':'))+';\n')
