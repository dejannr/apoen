'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { MapTerritory } from '@/components/daily-leaflet-map';

const MapPreview = dynamic(() => import('@/components/daily-leaflet-map'), { ssr:false, loading:()=> <div className="daily-map-loading">Učitavamo pregled mape…</div> });
const defaultRules = { jokerLimit:1, jokerMultiplier:3, mysteryBonusByCompleted:[20000,17500,15000,12500,10000,7500,5000,2500], guessCooldownSeconds:5, territoryBands:[{minBasisPoints:0,color:'#702F35',label:'Bez nagrade'},{minBasisPoints:1,color:'#AC594D',label:'Nizak rezultat'},{minBasisPoints:4000,color:'#035072',label:'Dobar rezultat'},{minBasisPoints:8000,color:'#522871',label:'Odličan rezultat'}] };
type Territory = MapTerritory & { displayOrder:number };
type Version = { id:string;name:string;version:number;outlineGeoJson:{type:'FeatureCollection';features:never[]};attribution:string;territories:Territory[] };
type SetData = {id:string;playDate:string;status:string;mapVersion:Version|null;assignments:{challengeId:string;territoryId:string;cityName:string}[];rulesSnapshot:typeof defaultRules|null;puzzle:{hasAnswer:boolean;tileRows:number;tileColumns:number;tileCount:number}|null;challenges:{id:string;position:number;mode:string;title:string;category:{name:string}}[]};

export default function DailyMapSetEditor({ setId }: { setId:string }) {
  const [set,setSet] = useState<SetData|null>(null);
  const [versions,setVersions] = useState<Version[]>([]);
  const [mapVersionId,setMapVersionId] = useState('');
  const [assignments,setAssignments] = useState<Record<string,string>>({});
  const [rules,setRules] = useState<typeof defaultRules>(defaultRules);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const [selectedPreview,setSelectedPreview] = useState<string|null>(null);
  const [importName,setImportName] = useState('TERITORIJA mapa');
  const [importVersion,setImportVersion] = useState(2);

  const refresh = useCallback(async () => {
    const [setResponse,mapResponse] = await Promise.all([fetch(`/api/admin/sets/${setId}/map`,{cache:'no-store'}),fetch('/api/admin/maps',{cache:'no-store'})]);
    if(!setResponse.ok||!mapResponse.ok)throw new Error('Mapa seta nije mogla da se učita.');
    const saved = await setResponse.json() as SetData;
    const all = await mapResponse.json() as Version[];
    const mapped = all.map((version)=>({...version,territories:version.territories.map((territory)=>({...territory,latitude:Number(territory.latitude),longitude:Number(territory.longitude)}))}));
    setSet(saved);setVersions(mapped);setMapVersionId(saved.mapVersion?.id??mapped[0]?.id??'');
    const current = Object.fromEntries(saved.assignments.map((item)=>[item.challengeId,item.territoryId]));
    if(saved.mapVersion&&saved.assignments.length===8)setAssignments(current);
    else if(mapped[0])setAssignments(Object.fromEntries(saved.challenges.map((challenge)=>[challenge.id,mapped[0].territories.find((territory)=>territory.displayOrder===challenge.position)?.id??''])));
    if(saved.rulesSnapshot)setRules(saved.rulesSnapshot);
    setImportVersion(Math.max(0,...mapped.map((version)=>version.version))+1);
  },[setId]);

  // The request is asynchronous; refresh hydrates this editor after mount.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(()=>{void refresh().catch((error)=>setMessage(error.message));},[refresh]);
  const selectedMap = versions.find((version)=>version.id===mapVersionId)??null;
  const editable = set?.status==='DRAFT';
  const previewTerritories = useMemo(()=>selectedMap?.territories.map((territory)=>({...territory,status:'UNPLAYED' as const,color:'#737985',label:'Neodigrano',basisPoints:0,baseAward:null,reward:null,maxBaseAward:5000,challenge:null}))??[],[selectedMap]);

  async function saveAssignments(){
    if(!selectedMap||!set)return;
    setBusy(true);setMessage('');
    try{
      const response=await fetch(`/api/admin/sets/${setId}/map`,{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({mapVersionId:selectedMap.id,assignments:set.challenges.map((challenge)=>({challengeId:challenge.id,territoryId:assignments[challenge.id]}))})});
      const result=await response.json();if(!response.ok)throw new Error(result.error??'Dodela gradova nije sačuvana.');
      await refresh();setMessage('Gradovi su dodeljeni izazovima.');
    }catch(error){setMessage((error as Error).message)}finally{setBusy(false)}
  }

  async function saveRules(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();setBusy(true);setMessage('');
    try{const response=await fetch(`/api/admin/sets/${setId}/rules`,{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(rules)});const result=await response.json();if(!response.ok)throw new Error(result.error??'Pravila nisu sačuvana.');await refresh();setMessage('Pravila dana su sačuvana.');}
    catch(error){setMessage((error as Error).message)}finally{setBusy(false)}
  }

  async function importMap(event:React.ChangeEvent<HTMLInputElement>){
    const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(!file)return;setBusy(true);setMessage('');
    try{
      const source=JSON.parse(await file.text());
      const payload={name:importName,version:importVersion,source:source.source,license:source.license,attribution:source.attribution,outlineGeoJson:source.outlineGeoJson,territories:(source.territories?.features??[]).map((feature:{properties:Territory;geometry:unknown})=>({...feature.properties,geometry:feature.geometry}))};
      const response=await fetch('/api/admin/maps',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});const result=await response.json();if(!response.ok)throw new Error(result.error??'Mapa nije mogla da se uveze.');
      await refresh();setMapVersionId(result.id);setAssignments(Object.fromEntries(set?.challenges.map((challenge)=>[challenge.id,result.territories.find((territory:Territory)=>territory.displayOrder===challenge.position)?.id??''])??[]));setMessage('Nova verzija mape je validirana i objavljena.');
    }catch(error){setMessage((error as Error).message)}finally{setBusy(false)}
  }

  if(!set)return <section className="admin-map-editor panel"><p>{message||'Učitavamo podešavanja mape…'}</p></section>;
  return <section className="admin-map-editor panel" aria-labelledby="daily-map-editor-title">
    <header><div><p className="eyebrow">DNEVNA MAPA</p><h2 id="daily-map-editor-title">Mapa, gradovi i pravila</h2></div><span className={`admin-map-status ${editable?'draft':'published'}`}>{editable?'NACRT':'OBJAVLJENO · ZAKLJUČANO'}</span></header>
    <p>Svaki grad dobija jedan izazov. Igrač može da bira bilo koji slobodan grad. Objavljen set, mapa, slika i pravila ostaju nepromenljivi.</p>
    <div className="admin-map-import">
      <h3>Uvezi verziju mape</h3><p>Izaberi validirani GeoJSON paket koji sadrži spoljni obris, osam poligona, pinove, izvor, licencu i atribuciju. Ub je obavezna teritorija.</p>
      <div className="admin-map-form-row"><label>Naziv verzije<input value={importName} onChange={(event)=>setImportName(event.target.value)}/></label><label>Broj verzije<input type="number" min="1" value={importVersion} onChange={(event)=>setImportVersion(Number(event.target.value))}/></label><label className="admin-map-file">GeoJSON paket<input type="file" accept="application/json,.json" disabled={!editable||busy} onChange={(event)=>void importMap(event)}/></label></div>
    </div>
    <div className="admin-map-settings">
      <label>Verzija mape<select value={mapVersionId} disabled={!editable||busy} onChange={(event)=>{setMapVersionId(event.target.value);const next=versions.find((item)=>item.id===event.target.value);if(next&&set)setAssignments(Object.fromEntries(set.challenges.map((challenge)=>[challenge.id,next.territories.find((territory)=>territory.displayOrder===challenge.position)?.id??''])));}}>{versions.map((version)=><option key={version.id} value={version.id}>{version.name} · v{version.version}</option>)}</select></label>
      <div className="admin-map-assignment-list">{set.challenges.map((challenge)=><label key={challenge.id}><span><b>{String(challenge.position).padStart(2,'0')}</b><span>{challenge.title}<small>{challenge.category.name} · {challenge.mode}</small></span></span><select disabled={!editable||busy||!selectedMap} value={assignments[challenge.id]??''} onChange={(event)=>setAssignments((current)=>({...current,[challenge.id]:event.target.value}))}><option value="">Izaberi grad</option>{selectedMap?.territories.map((territory)=><option key={territory.id} value={territory.id} disabled={Object.entries(assignments).some(([id,value])=>id!==challenge.id&&value===territory.id)}>{territory.cityName} · {territory.areaLabel}</option>)}</select></label>)}</div>
      {selectedMap&&<div className="admin-map-preview"><MapPreview outline={selectedMap.outlineGeoJson} territories={previewTerritories} selectedId={selectedPreview} onSelect={setSelectedPreview}/><p>{selectedMap.attribution}</p></div>}
      {editable&&<button className="button" disabled={busy||!selectedMap||set.challenges.length!==8} onClick={()=>void saveAssignments()}>{busy?'Čuvam…':'Sačuvaj dodelu gradova'}</button>}
    </div>
    <form className="admin-map-rules" onSubmit={(event)=>void saveRules(event)}>
      <h3>Pravila i nagrade</h3>
      <div className="admin-map-form-row"><label>Broj džokera dnevno<input type="number" min="0" max="3" value={rules.jokerLimit} disabled={!editable||busy} onChange={(event)=>setRules({...rules,jokerLimit:Number(event.target.value)})}/></label><label>Množilac džokera<input type="number" min="1" max="5" value={rules.jokerMultiplier} disabled={!editable||busy} onChange={(event)=>setRules({...rules,jokerMultiplier:Number(event.target.value)})}/></label><label>Razmak između pogađanja (s)<input type="number" min="1" max="60" value={rules.guessCooldownSeconds} disabled={!editable||busy} onChange={(event)=>setRules({...rules,guessCooldownSeconds:Number(event.target.value)})}/></label><label>Bonus po broju završenih izazova<input value={rules.mysteryBonusByCompleted.join(', ')} disabled={!editable||busy} onChange={(event)=>setRules({...rules,mysteryBonusByCompleted:event.target.value.split(',').map((value)=>Number(value.trim())||0)})}/></label></div>
      <div className="admin-map-band-list">{rules.territoryBands.map((band,index)=><div key={band.minBasisPoints}><span>{index===0?'0%':`${band.minBasisPoints/100}%+`}</span><input aria-label={`Boja praga ${index+1}`} value={band.color} disabled={!editable||busy} onChange={(event)=>setRules({...rules,territoryBands:rules.territoryBands.map((item,i)=>i===index?{...item,color:event.target.value}:item)})}/><input aria-label={`Oznaka praga ${index+1}`} value={band.label} disabled={!editable||busy} onChange={(event)=>setRules({...rules,territoryBands:rules.territoryBands.map((item,i)=>i===index?{...item,label:event.target.value}:item)})}/></div>)}</div>
      {editable&&<button className="button secondary" disabled={busy}>{busy?'Čuvam…':'Sačuvaj pravila dana'}</button>}
    </form>
    {set.puzzle&&<div className="admin-map-puzzle-status"><h3>Misteriozna slika</h3><p>{set.puzzle.hasAnswer?'Odgovor unet':'Odgovor nedostaje'} · {set.puzzle.tileCount}/{set.puzzle.tileRows*set.puzzle.tileColumns} privatnih pločica · {set.puzzle.tileRows} × {set.puzzle.tileColumns}</p></div>}
    {message&&<p role="status" className="admin-message">{message}</p>}
  </section>;
}
