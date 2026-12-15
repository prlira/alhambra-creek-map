"""Write data/stops.geojson: the 13 areas of interest from the Alhambra Creek Site Briefer.
Coordinates are typed from the briefer (degrees, minutes, seconds); text is rewritten in plain words."""
import json, pathlib
def dd(d,m,s): return round(d+m/60+s/3600,5)
S=[
("AOI 1","Briones ridge headwaters",(37,56,33.7),(122,8,13.0),"Zone X (low risk)","?","Public (East Bay Regional Parks)",
 "Steep grassy ridges where the creek begins as seasonal swales. Clay soils shed rain fast, so look for trail erosion.","About a 25 min walk from the Briones Rd Staging Area."),
("AOI 2","Briones saddle",(37,57,14.4),(122,8,6.1),"Zone X (low risk)","N1 (nearest)","Public (East Bay Regional Parks)",
 "A gentle saddle on the upper divide. Grassland and parkland, no mapped wetlands.","Right at the Briones Rd Staging Area trailhead."),
("AOI 3","Chelsea Dr tributary",(37,58,44.2),(122,8,18.4),"Zone X, shaded X nearby","N4 / N1 nearby","Private (5168 Chelsea Dr)",
 "Valley edge with tree canopy and a creekside buffer, about 70 m from the John Muir National Historic Site.","Private land: ask the owner before entering."),
("AOI 4","John Muir gravesite",(37,58,39.2),(122,7,27.3),"Zone A / X boundary","N4","National Park Service",
 "Valley floor with pasture, an old orchard and creekside woods along the Strentzel tributary.","Coordinate access with the National Park Service."),
("AOI 5","5175 Alhambra Valley Rd",(37,58,10.9),(122,10,8.7),"Zone AE (100-year)","N3","Private, <100 ft from the road",
 "Flat floodplain right along the main creek. High banks that can erode.","Private land: try viewing from Alhambra Valley Rd."),
("AOI 6","5610 Alhambra Valley Rd",(37,58,19.4),(122,9,41.4),"Zone X","N1, N2","Private",
 "Gentle fan of pasture draining to upper tributaries. Clay soils that swell when wet.","Private land: ask the owner before entering."),
("AOI 7","Lower valley farmland",(38,0,41.5),(122,10,41.5),"Zone AE / A","N1, N3","Private farmland (APN 362-070-014)",
 "Broad valley floor where tributaries meet the main creek, with crop fields and drainage ditches.","Private land: ask the owner before entering."),
("AOI 8","Sky Ranch (John Muir Land Trust)",(37,59,17.8),(122,9,16.0),"Zone X","N2, N4 (nearest)","John Muir Land Trust",
 "Steep oak and grass hills in a landslide-prone area, with gullies in the ravines.","About a 1-mile hike from the nearest parking."),
("AOI 9","Vaca Creek Trail",(37,58,1.9),(122,8,25.0),"Zone AE (100-year)","N2","Public trail",
 "A narrow creek cutting down into its bed, with a green corridor of creekside trees.","Easy access from the Vaca Creek Trail."),
("AOI 10","Arroyo del Hambre at Vaca Creek Way",(37,57,55.8),(122,8,25.0),"Zone AE (100-year)","N2","Public street",
 "Low, gentle valley bottom where Arroyo del Hambre runs through a neighbourhood.","Easy to view from Vaca Creek Way."),
("AOI 11","Arroyo del Hambre at Oak Bridge Ln",(37,57,55.5),(122,7,54.5),"Zone AE (100-year)","N4","Public street",
 "Creek channel and floodplain terrace with shady banks that may be eroding.","View from Oak Bridge Ln."),
("AOI 12","Strentzel Meadow",(37,58,41.5),(122,7,35.6),"Zone AE (flood storage)","N4 (nearest)","Flood control facility",
 "A meadow and detention basin that holds floodwater: nature-based and built flood control working together.","Easy access."),
("AOI 13","Downtown at the Amtrak lot",(38,1,6.2),(122,8,23.4),"Zone AE (100-year)","A3 (nearest)","City of Martinez",
 "Tidal reach near Carquinez Strait. Mud and sand settle here; the City plans to remove it.","Very easy access from the Amtrak parking lot."),
]
fs=[]
for i,(id_,name,la,lo,fema,ch,owner,about,access) in enumerate(S,1):
    lat=dd(*la); lon=-dd(*lo)
    fs.append({"type":"Feature","geometry":{"type":"Point","coordinates":[lon,lat]},
     "properties":{"id":id_,"n":i,"name":name,"fema":fema,"channel":ch,"owner":owner,"about":about,"access":access,
       "public": owner.startswith(("Public","City","National","John Muir","Flood"))}})
json.dump({"type":"FeatureCollection","features":fs},open(pathlib.Path(__file__).resolve().parent.parent / 'data' / 'stops.geojson', 'w'),indent=1)
