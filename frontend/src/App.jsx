
import React, { useEffect, useState } from "react";

const API = (window.__API_URL__) ? window.__API_URL__ : (process.env.REACT_APP_API_URL || '/api');

function App(){
  const [plants, setPlants] = useState([]);
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState({ name: '', location: '', owner: '' });
  const [newSensor, setNewSensor] = useState({ type: '', model: '', uid: '' });
  const [measurements, setMeasurements] = useState([]);
  const [sensorValue, setSensorValue] = useState('');

  useEffect(()=>{ fetchPlants(); }, []);

  async function fetchPlants(){
    try {
      const res = await fetch(API + '/plants');
      const data = await res.json();
      setPlants(data);
    } catch(e){ console.error(e); alert('Errore connessione al server'); }
  }

  async function createPlant(e){
    e.preventDefault();
    if(!form.name) return alert('Inserisci il nome impianto');
    const res = await fetch(API + '/plants', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(form) });
    if(res.ok){ setForm({ name:'', location:'', owner:'' }); fetchPlants(); }
    else { alert('Errore creazione impianto'); }
  }

  async function loadPlant(id){
    try {
      const res = await fetch(API + '/plants/' + id);
      const p = await res.json();
      setSelected(p);
      if(p.sensors && p.sensors.length){
        const sid = p.sensors[0].id;
        const r2 = await fetch(API + '/sensors/' + sid + '/measurements?limit=50');
        setMeasurements(await r2.json());
      } else {
        setMeasurements([]);
      }
    } catch(e){ console.error(e); alert('Errore caricamento impianto'); }
  }

  async function addSensor(e){
    e.preventDefault();
    if(!newSensor.type) return alert('Inserisci il tipo sensore');
    const pid = selected.id;
    const r = await fetch(API + '/plants/' + pid + '/sensors', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(newSensor) });
    if(r.ok){ setNewSensor({ type:'', model:'', uid:'' }); loadPlant(pid); }
    else alert('Errore aggiunta sensore');
  }

  async function postMeasurement(sensorId){
    if(sensorValue === '') return alert('Inserisci valore');
    const payload = { value: parseFloat(sensorValue), unit: '', measured_at: new Date().toISOString() };
    const r = await fetch(API + '/sensors/' + sensorId + '/measurements', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload) });
    if(r.ok){ setSensorValue(''); if(selected) loadPlant(selected.id); }
    else alert('Errore invio misura');
  }

  return (
    <div style={{padding:20, maxWidth:1000, margin:'0 auto'}}>
      <h1>Gestione Impianti Termici</h1>
      <div style={{display:'flex', gap:20}}>
        <div style={{flex:1}}>
          <h3>Impianti</h3>
          <ul style={{listStyle:'none', padding:0}}>
            {plants.map(p => (
              <li key={p.id} style={{padding:8, borderBottom:'1px solid #e2e8f0', cursor:'pointer'}} onClick={()=>loadPlant(p.id)}>
                <strong>{p.name}</strong><br/>
                <small>{p.location || '—'}</small>
              </li>
            ))}
          </ul>

          <form onSubmit={createPlant} style={{marginTop:12}}>
            <input placeholder="Nome" value={form.name} onChange={e=>setForm({...form,name:e.target.value})} style={{width:'100%',padding:8,marginBottom:8}} />
            <input placeholder="Località" value={form.location} onChange={e=>setForm({...form,location:e.target.value})} style={{width:'100%',padding:8,marginBottom:8}} />
            <input placeholder="Proprietario" value={form.owner} onChange={e=>setForm({...form,owner:e.target.value})} style={{width:'100%',padding:8,marginBottom:8}} />
            <button style={{width:'100%',padding:10}}>Aggiungi impianto</button>
          </form>
        </div>

        <div style={{flex:2}}>
          {selected ? (
            <div style={{background:'#fff', padding:12, borderRadius:8}}>
              <h2>{selected.name}</h2>
              <div style={{color:'#6b7280'}}>{selected.location} • {selected.owner}</div>

              <h4 style={{marginTop:12}}>Sensori</h4>
              <div style={{display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:10}}>
                {selected.sensors && selected.sensors.length ? selected.sensors.map(s => (
                  <div key={s.id} style={{padding:8, border:'1px solid #e6eef6', borderRadius:6}}>
                    <div><strong>{s.type}</strong></div>
                    <div style={{fontSize:12,color:'#6b7280'}}>Modello: {s.model || '—'}</div>
                    <div style={{fontSize:12,color:'#6b7280'}}>UID: {s.uid || '—'}</div>
                    <div style={{marginTop:8}}>
                      <input placeholder="valore" value={sensorValue} onChange={e=>setSensorValue(e.target.value)} style={{width:'100%',padding:6,marginBottom:6}} />
                      <button onClick={()=>postMeasurement(s.id)} style={{width:'100%',padding:8}}>Invia misura</button>
                    </div>
                  </div>
                )) : <div>Nessun sensore</div>}
              </div>

              <form onSubmit={addSensor} style={{marginTop:12, display:'flex', gap:8}}>
                <input placeholder="tipo (es. temperature)" value={newSensor.type} onChange={e=>setNewSensor({...newSensor,type:e.target.value})} style={{flex:1,padding:8}} />
                <input placeholder="modello" value={newSensor.model} onChange={e=>setNewSensor({...newSensor,model:e.target.value})} style={{flex:1,padding:8}} />
                <input placeholder="uid" value={newSensor.uid} onChange={e=>setNewSensor({...newSensor,uid:e.target.value})} style={{flex:1,padding:8}} />
                <button style={{padding:8}}>Aggiungi</button>
              </form>

              <h4 style={{marginTop:16}}>Storico misure (primo sensore)</h4>
              {measurements.length === 0 ? <div>Nessuna misura</div> : (
                <table style={{width:'100%',borderCollapse:'collapse'}}>
                  <thead><tr><th style={{textAlign:'left',borderBottom:'1px solid #e2e8f0'}}>Data</th><th style={{textAlign:'left',borderBottom:'1px solid #e2e8f0'}}>Valore</th></tr></thead>
                  <tbody>
                    {measurements.map(m => (
                      <tr key={m.id}><td style={{padding:6}}>{new Date(m.measured_at).toLocaleString()}</td><td style={{padding:6}}>{m.value} {m.unit || ''}</td></tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          ) : (
            <div style={{padding:20, background:'#fff', borderRadius:8}}>Seleziona un impianto o creane uno nuovo.</div>
          )}
        </div>
      </div>
    </div>
  );
}

export default App;
