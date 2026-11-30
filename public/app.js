const API = "";
let token = localStorage.getItem("pima_token") || "";
let vehiclesCache = [], driversCache = [], tanksCache = [];

const money = n => "KSh " + Number(n || 0).toLocaleString("en-KE",{maximumFractionDigits:2});
const litres = n => Number(n || 0).toLocaleString("en-KE",{maximumFractionDigits:1}) + " L";
const esc = s => String(s ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const authHeaders = () => ({ "Content-Type":"application/json", ...(token?{Authorization:"Bearer "+token}:{}) });

async function api(url, options={}) {
  console.log("API REQUEST:", API + url);
console.log("METHOD:", options.method || "GET");
  const response = await fetch(API+url,{...options,headers:{...authHeaders(),...(options.headers||{})}});
  const data = await response.json().catch(()=>({}));
  if(!response.ok) throw new Error(data.message || "Request failed");
  return data;
}
function toast(message) {
  const el=document.getElementById("toast"); el.textContent=message; el.style.display="block";
  setTimeout(()=>el.style.display="none",3000);
}
function handleLogin(event) {
  event.preventDefault();
  const username=document.getElementById("username").value.trim();
  const password=document.getElementById("password").value;
  const role=document.getElementById("role").value;
  api("/api/auth/login",{method:"POST",body:JSON.stringify({username,password,role})})
    .then(data=>{token=data.token;localStorage.setItem("pima_token",token);showApp();})
    .catch(e=>toast(e.message));
}
function handleLogout() {
  token="";localStorage.removeItem("pima_token");
  document.getElementById("view-app").style.display="none";
  document.getElementById("view-login").style.display="flex";
}
function showApp(){
  document.getElementById("view-login").style.display="none";
  document.getElementById("view-app").style.display="block";
  refreshAll();
}
function switchTab(tabId,element){
  document.querySelectorAll(".tab-pane").forEach(t=>t.classList.remove("active"));
  document.querySelectorAll(".nav a").forEach(a=>a.classList.remove("active"));
  document.getElementById(tabId).classList.add("active");
  if(element)element.classList.add("active");
  refreshAll();
}
function closeModal(){document.getElementById("appModal").style.display="none";}
function showForm(title,fields,onSubmit){
  document.getElementById("modalTitle").textContent=title;
  const form=document.getElementById("modalForm");
  form.innerHTML=fields.map(f=>`<div class="form-group"><label for="${f.name}">${f.label}</label>${f.type==="select"
    ?`<select class="form-control" id="${f.name}" name="${f.name}" ${f.required===false?"":"required"}>${f.options.map(o=>`<option value="${esc(o.value)}">${esc(o.label)}</option>`).join("")}</select>`
    :`<input class="form-control" id="${f.name}" name="${f.name}" type="${f.type||"text"}" ${f.step?`step="${f.step}"`:""} ${f.min!==undefined?`min="${f.min}"`:""} ${f.required===false?"":"required"}>`}</div>`).join("")+
    `<button class="btn" type="submit">Save</button> <button class="btn" type="button" onclick="closeModal()">Cancel</button>`;
  form.onsubmit=async e=>{e.preventDefault();const data=Object.fromEntries(new FormData(form).entries());try{await onSubmit(data);closeModal();toast("Saved successfully");await refreshAll();}catch(err){toast(err.message);}};
  document.getElementById("appModal").style.display="flex";
}
function openVehicleForm(){
  showForm("Register vehicle",[
    {name:"registration_number",label:"Registration number"},
    {name:"model",label:"Make and model"},
    {name:"fuel_type",label:"Fuel type",type:"select",options:[{value:"Diesel",label:"Diesel"},{value:"Petrol",label:"Petrol"}]},
    {name:"tank_capacity",label:"Tank capacity (litres)",type:"number",step:"0.1",min:0},
    {name:"odometer",label:"Current odometer (km)",type:"number",step:"0.1",min:0},
    {name:"status",label:"Status",type:"select",options:[{value:"Active",label:"Active"},{value:"Maintenance",label:"In workshop"},{value:"Inactive",label:"Inactive"}]}
  ],d=>api("/api/vehicles",{method:"POST",body:JSON.stringify(d)}));
}
async function openDriverForm() {
  showForm("Register New Driver", [
    {name: "full_name", label: "Full Name", required: true},
    {name: "phone_number", label: "Phone Number", required: false},
    {name: "license_number", label: "License Number", required: false}
  ], async data => {
    try {
      await api("/api/drivers", {
        method: "POST",
        body: JSON.stringify(data)
      });
      alert("Driver registered successfully!");
      await refreshDrivers();
    } catch (error) {
      alert("Registration failed. Check the driver's details and license number.");
    }
  });
}
async function refreshDrivers() {
  driversCache = await api("/api/drivers");

  const tbody = document.getElementById("driversBody");

  if (!tbody) return;

  tbody.innerHTML = "";

  if (driversCache.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="5">No drivers registered yet.</td>
      </tr>
    `;
    return;
  }

  driversCache.forEach(driver => {
    tbody.innerHTML += `
      <tr>
        <td>${driver.id}</td>
        <td>${driver.full_name}</td>
        <td>${driver.phone_number || "-"}</td>
        <td>${driver.license_number || "-"}</td>
        <td>
          <button onclick="editDriver(${driver.id})">Edit</button>
          <button onclick="deleteDriver(${driver.id})">Delete</button>
        </td>
      </tr>
    `;
  });
}async function editDriver(id) {
  const driver = driversCache.find(d => Number(d.id) === Number(id));

  if (!driver) {
    alert("Driver not found.");
    return;
  }

  const full_name = prompt("Enter driver's full name:", driver.full_name);
  if (full_name === null) return;

  const phone_number = prompt(
    "Enter phone number:",
    driver.phone_number || ""
  );
  if (phone_number === null) return;

  const license_number = prompt(
    "Enter license number:",
    driver.license_number || ""
  );
  if (license_number === null) return;

  try {
    const result = await api(`/api/drivers/${id}`, {
      method: "PUT",
      body: JSON.stringify({
        full_name: full_name.trim(),
        phone_number: phone_number.trim(),
        license_number: license_number.trim()
      })
    });

    alert(result.message || "Driver updated successfully.");

    await refreshDrivers();

  } catch (error) {
    console.error("Edit driver error:", error);
    alert(error.message);
  }
}
async function deleteDriver(id) {
  const driver = driversCache.find(
    d => Number(d.id) === Number(id)
  );

  if (!driver) {
    alert("Driver not found.");
    return;
  }

  if (!confirm(`Are you sure you want to delete ${driver.full_name}?`)) {
    return;
  }

  try {
    const result = await api(`/api/drivers/${id}`, {
      method: "DELETE"
    });

    alert(result.message || "Driver deleted successfully.");

    await refreshDrivers();

  } catch (error) {
    alert("Deletion failed: " + error.message);
    console.error("Delete error:", error);
  }
}
async function openDispenseForm(){
  await loadLookups();
  showForm("Record fuel dispense",[
    {name:"vehicle_id",label:"Vehicle",type:"select",options:vehiclesCache.map(v=>({value:v.id,label:v.registration_number+" — "+v.model}))},
    {name:"driver_id",label:"Driver",type:"select",required:false,options:[{value:"",label:"Select driver"},...driversCache.map(d=>({value:d.id,label:d.full_name}))]},
    {name:"tank_id",label:"Storage tank",type:"select",required:false,options:[{value:"",label:"Not linked to a tank"},...tanksCache.map(t=>({value:t.id,label:t.name+" ("+litres(t.current_stock)+" available)"}))]},
    {name:"pump_station",label:"Pump station"},
    {name:"fuel_date",label:"Date and time",type:"datetime-local"},
    {name:"litres",label:"Litres dispensed",type:"number",step:"0.1",min:0.1},
    {name:"unit_price",label:"Price per litre (KSh)",type:"number",step:"0.01",min:0},
    {name:"odometer",label:"Odometer reading (km)",type:"number",step:"0.1",min:0},
    {name:"notes",label:"Notes",required:false}
  ],d=>{d.vehicle_id=Number(d.vehicle_id);d.driver_id=d.driver_id?Number(d.driver_id):null;d.tank_id=d.tank_id?Number(d.tank_id):null;return api("/api/fuel",{method:"POST",body:JSON.stringify(d)});});
  const date=document.getElementById("fuel_date");if(date)date.value=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16);
}
async function openTankDeliveryForm(){
  await loadLookups();
  showForm("Record bulk fuel delivery",[
    {name:"tank_id",label:"Storage tank",type:"select",options:tanksCache.map(t=>({value:t.id,label:t.name}))},
    {name:"delivery_date",label:"Delivery date",type:"date"},
    {name:"litres",label:"Litres delivered",type:"number",step:"0.1",min:0.1},
    {name:"unit_price",label:"Price per litre (KSh)",type:"number",step:"0.01",min:0},
    {name:"supplier",label:"Supplier",required:false}
  ],d=>{d.tank_id=Number(d.tank_id);return api("/api/tanks/deliveries",{method:"POST",body:JSON.stringify(d)});});
}
async function loadLookups(){
  [vehiclesCache,driversCache,tanksCache]=await Promise.all([api("/api/vehicles"),api("/api/drivers"),api("/api/tanks")]);
}
function badge(status){
  const cls=status==="Diesel"?"badge-diesel":status==="Petrol"?"badge-petrol":status==="Maintenance"?"badge-maintenance":status==="Flagged"?"badge-flagged":"badge-active";
  return `<span class="badge ${cls}">${esc(status)}</span>`;
}
async function refreshDashboard(){
  const d=await api("/api/dashboard");
  const set=(id,val)=>{const e=document.getElementById(id);if(e)e.textContent=val;};
  set("monthlyFuel",litres(d.monthly_fuel));set("totalFuelCost",money(d.total_cost));
  set("activeFleet",`${d.active_fleet} / ${d.total_vehicles}`);
  set("avgEfficiency",d.average_efficiency !== null? `${d.average_efficiency} km/L`: "Awaiting data");
  set("vehicleTotal",`${d.total_vehicles} Units`);set("vehicleActive",`${d.active_fleet} Units`);
  set("vehicleMaintenance",`${d.maintenance} Units`);
  set("fleetEconomy",d.average_efficiency !== null? `${d.average_efficiency} km/L`: "Awaiting data");
  set("todayLitres",litres(d.today_litres));set("todayCost",money(d.today_cost));
  set("verifiedAudits",`${d.verified} / ${d.today_count}`);set("flaggedCount",`${d.flagged} Flagged`);
  set("totalStock",litres(d.tank_stock));set("tankCount",`${d.tank_count} Tanks`);
  set("stockValue","See delivery records");
  const fuel=await api("/api/fuel");
  document.getElementById("recentDispenseBody").innerHTML=fuel.slice(0,5).map(f=>`<tr>
    <td>${esc(new Date(f.fuel_date).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}))}</td>
    <td>${esc(f.registration_number)}</td><td>${esc(f.driver_name||"—")}</td><td>${badge(f.fuel_type)}</td>
    <td>${litres(f.litres)}</td><td>${money(f.cost)}</td></tr>`).join("")||'<tr><td colspan="6">No transactions yet</td></tr>';
}
async function refreshVehicles(){
  vehiclesCache=await api("/api/vehicles");
  const body=document.getElementById("vehiclesBody");
  if(body)body.innerHTML=vehiclesCache.map(v=>`<tr>
    <td><strong>${esc(v.registration_number)}</strong></td><td>${esc(v.model)}</td><td>${esc(v.driver_name||"—")}</td>
    <td>${badge(v.fuel_type)}</td><td>${litres(v.tank_capacity)}</td><td>${Number(v.odometer).toLocaleString()} km</td><td>${badge(v.status)}</td></tr>`).join("")||'<tr><td colspan="7">No vehicles registered</td></tr>';
}
async function refreshFuel(){
  const records=await api("/api/fuel");
  document.getElementById("dispenseBody").innerHTML=records.map(f=>`<tr>
    <td>#${esc(f.transaction_code||f.id)}</td><td>${esc(new Date(f.fuel_date).toLocaleString())}</td>
    <td>${esc(f.registration_number)}</td><td>${esc(f.driver_name||"—")}</td><td>${esc(f.pump_station||"—")}</td>
    <td>${badge(f.fuel_type)}</td><td>${litres(f.litres)}</td><td>${money(f.cost)}</td><td>${badge(f.audit_status)}</td></tr>`).join("")||'<tr><td colspan="9">No fuel transactions yet</td></tr>';
}
async function refreshTanks(){
  tanksCache=await api("/api/tanks");
  const total=tanksCache.reduce((s,t)=>s+Number(t.current_stock),0);
  const e=document.getElementById("tankCards");
  e.innerHTML=tanksCache.map(t=>{const pct=Math.min(100,Math.round(t.current_stock/t.capacity*100));return `<div class="card">
    <div style="display:flex;justify-content:space-between;margin-bottom:.5rem"><strong>🛢️ ${esc(t.name)}</strong><span>${pct}%</span></div>
    <div class="gauge-track"><div class="fill" style="width:${pct}%"></div></div>
    <p style="font-size:.8rem;color:lightgray;margin-top:.5rem">${litres(t.current_stock)} / ${litres(t.capacity)} ${pct<25?"(Refill soon)":"(Normal)"}</p>
  </div>`;}).join("");
  document.getElementById("totalStock").textContent=litres(total);
}
async function refreshReports(){
  const [monthly,eff]=await Promise.all([api("/api/reports/monthly"),api("/api/reports/efficiency")]);
  const max=Math.max(1,...monthly.map(x=>x.litres));
  document.getElementById("consumptionReport").innerHTML=monthly.map(x=>`<div class="chart-bar-item">
    <div class="chart-bar-meta"><span>${esc(x.month)}</span><span>${litres(x.litres)} · ${money(x.cost)}</span></div>
    <div class="chart-bar-track"><div class="fill" style="width:${x.litres/max*100}%"></div></div></div>`).join("")||"No report data yet";
  document.getElementById("efficiencyReport").innerHTML=eff.map(x=>`<tr><td>${esc(x.registration_number)} · ${esc(x.model)}</td><td>${Number(x.distance).toLocaleString()} km</td><td>${litres(x.litres)}</td><td>${x.efficiency} km/L</td></tr>`).join("")||'<tr><td colspan="4">Not enough odometer readings to calculate efficiency</td></tr>';
}
async function refreshAll(){
  if(!token)return;
  try{await Promise.all([refreshDashboard(),refreshVehicles(),refreshDrivers(),refreshFuel(),refreshTanks(),refreshReports()]);}
  catch(e){if(e.message.includes("Authentication"))handleLogout();else toast(e.message);}
}
function exportReport(){
  api("/api/fuel").then(rows=>{
    const cols=["transaction_code","fuel_date","registration_number","driver_name","fuel_type","litres","unit_price","cost","odometer","audit_status"];
    const csv=[cols.join(","),...rows.map(r=>cols.map(c=>`"${String(r[c]??"").replace(/"/g,'""')}"`).join(","))].join("\n");
    const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv"}));a.download="pima-lita-fuel-report.csv";a.click();URL.revokeObjectURL(a.href);
  }).catch(e=>toast(e.message));
}
document.addEventListener("DOMContentLoaded",()=>{
  const search=document.getElementById("vehicleSearch");
  if(search)search.addEventListener("input",async()=>{try{const rows=await api("/api/vehicles?search="+encodeURIComponent(search.value));document.getElementById("vehiclesBody").innerHTML=rows.map(v=>`<tr><td><strong>${esc(v.registration_number)}</strong></td><td>${esc(v.model)}</td><td>${esc(v.driver_name||"—")}</td><td>${badge(v.fuel_type)}</td><td>${litres(v.tank_capacity)}</td><td>${Number(v.odometer).toLocaleString()} km</td><td>${badge(v.status)}</td></tr>`).join("");}catch(e){toast(e.message);}});
  if(token)showApp();
});
