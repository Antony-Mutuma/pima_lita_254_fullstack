require("dotenv").config();
const express = require("express");
const cors = require("cors");
const jwt = require("jsonwebtoken");
const path = require("path");
const db = require("./database");
const bcryptjs = require("bcryptjs");

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || "development-only-change-me";

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

function auth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ message: "Authentication required" });
  try { req.user = jwt.verify(token, JWT_SECRET); next(); }
  catch { return res.status(401).json({ message: "Session expired. Please log in again." }); }
}
function allowRoles(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({
        message: "You are not authorized to access this feature"
      });
    }

    next();
  };
}

function adminOnly(req,res,next) {
  if (req.user.role !== "System Administrator") return res.status(403).json({message:"Administrator access required"});
  next();
}
const number = v => Number.isFinite(Number(v)) ? Number(v) : NaN;
app.get("/api/health", (req,res) => res.json({status:"ok",system:"Pima Lita 254"}));
app.get("/api/test-route", (req, res) => {
  console.log("TEST ROUTE ACCESSED");

  res.json({
    message: "API routes are working correctly"
  });
});
app.post("/api/auth/login", (req,res) => {
  const {username,password,role} = req.body || {};
  if (!username || !password || !role) return res.status(400).json({message:"Enter username, password and role"});
  const user = db.prepare("SELECT * FROM users WHERE username=?").get(username);
  if (!user || user.role !== role || !bcrypt.compareSync(password,user.password_hash))
    return res.status(401).json({message:"Invalid login details"});
  const token = jwt.sign({id:user.id,username:user.username,role:user.role},JWT_SECRET,{expiresIn:"8h"});
res.json({
  message: "Login successful",
  token: token,
  user: {
    id: user.id,
    username: user.username,
    role: user.role
  }
});
});

app.get("/api/me",auth,(req,res)=>res.json({user:req.user}));

app.get("/api/vehicles",auth,(req,res)=>{
  const q = `%${req.query.search || ""}%`;
  res.json(db.prepare(`SELECT v.*, d.full_name AS driver_name
    FROM vehicles v LEFT JOIN fuel_records f ON f.vehicle_id=v.id
    LEFT JOIN drivers d ON d.id=f.driver_id
    WHERE v.registration_number LIKE ? OR v.model LIKE ?
    GROUP BY v.id ORDER BY v.id DESC`).all(q,q));
});
app.post("/api/vehicles",auth,allowRoles("Fleet Manager"),(req,res)=>{
  const {registration_number,model,fuel_type,tank_capacity=0,odometer=0,status="Active"}=req.body||{};
  if(!registration_number||!model||!["Diesel","Petrol"].includes(fuel_type)||number(tank_capacity)<0||number(odometer)<0)
    return res.status(400).json({message:"Provide a valid registration, model, fuel type, capacity and odometer"});
  try {
    const info=db.prepare(`INSERT INTO vehicles(registration_number,model,fuel_type,tank_capacity,odometer,status)
      VALUES(?,?,?,?,?,?)`).run(registration_number.trim().toUpperCase(),model.trim(),fuel_type,number(tank_capacity),number(odometer),status);
    res.status(201).json({message:"Vehicle added",id:info.lastInsertRowid});
  } catch(e){res.status(409).json({message:"Registration number already exists"});}
});
app.get("/api/vehicle-flags", auth, (req, res) => {
  const flags = db.prepare(`
    SELECT
      vf.id,
      vf.vehicle_id,
      vf.reason,
      vf.flagged_at,
      v.registration_number,
      v.model,
      u.username AS flagged_by
    FROM vehicle_flags vf
    JOIN vehicles v ON v.id = vf.vehicle_id
    LEFT JOIN users u ON u.id = vf.flagged_by
    WHERE vf.resolved = 0
    ORDER BY vf.flagged_at DESC
  `).all();

  res.json(flags);
});
app.post("/api/vehicles/:id/flag", auth, allowRoles("System Administrator", "Fleet Manager"), (req, res) => {
  const vehicleId = Number(req.params.id);
  const reason = String(req.body.reason || "").trim();

  if (!Number.isInteger(vehicleId) || vehicleId <= 0) {
    return res.status(400).json({ message: "Invalid vehicle ID" });
  }

  if (!reason) {
    return res.status(400).json({ message: "Enter a reason for flagging" });
  }

  const vehicle = db.prepare(
    "SELECT id FROM vehicles WHERE id = ?"
  ).get(vehicleId);

  if (!vehicle) {
    return res.status(404).json({ message: "Vehicle not found" });
  }

  const result = db.prepare(`
    INSERT INTO vehicle_flags (vehicle_id, reason, flagged_by)
    VALUES (?, ?, ?)
  `).run(vehicleId, reason, req.user.id);

  res.status(201).json({
    message: "Vehicle flagged successfully",
    flag_id: result.lastInsertRowid
  });
});
app.put("/api/vehicles/:id", auth, allowRoles("Fleet Manager"), (req, res) => {
  const {
    registration_number,
    model,
    fuel_type,
    tank_capacity,
    odometer,
    status
  } = req.body || {};
  const capacity = Number(tank_capacity);
  const reading = Number(odometer);
  if (
    !registration_number ||
    !model ||
    !["Diesel", "Petrol"].includes(fuel_type) ||
    !["Active", "Maintenance", "Inactive"].includes(status) ||
    !Number.isFinite(capacity) ||
    capacity <= 0 ||
    !Number.isFinite(reading) ||
    reading < 0
  ) {
    return res.status(400).json({
      message: "Invalid vehicle details"
    });
  }
  try {
    const result = db.prepare(`
      UPDATE vehicles
      SET registration_number = ?,
          model = ?,
          fuel_type = ?,
          tank_capacity = ?,
          odometer = ?,
          status = ?
      WHERE id = ?
    `).run(
      registration_number.trim().toUpperCase(),
      model.trim(),
      fuel_type,
      capacity,
      reading,
      status,
      req.params.id
    );
    if (result.changes === 0) {
      return res.status(404).json({
        message: "Vehicle not found"
      });
    }
    res.json({
      message: "Vehicle updated successfully"
    });
  } catch (e) {
    console.error("VEHICLE UPDATE ERROR:", e);
    if (e.code === "SQLITE_CONSTRAINT_UNIQUE") {
      return res.status(409).json({
        message: "This registration number already exists"
      });
    }
    res.status(500).json({
      message: "An error occurred while updating the vehicle"
    });
  }
});
app.delete("/api/vehicles/:id",auth,adminOnly,(req,res)=>{
  try {
    const result=db.prepare("DELETE FROM vehicles WHERE id=?").run(req.params.id);
    if(!r.changes)return res.status(404).json({message:"Vehicle not found"});
    res.json({message:"Vehicle deleted"});
  } catch(error){res.status(409).json({message:"Vehicle has fuel records and cannot be deleted"});}
});
app.get("/api/drivers", auth, (req, res) => {
  res.json(
    db.prepare("SELECT * FROM drivers ORDER BY full_name").all()
  );
});
app.post("/api/drivers", auth, (req, res) => {
  const { full_name, phone_number, license_number } = req.body || {};

  if (!full_name || !full_name.trim()) {
    return res.status(400).json({
      message: "Driver name is required"
    });
  }
  try {
    const r = db.prepare(
      "INSERT INTO drivers(full_name, phone_number, license_number) VALUES(?,?,?)"
    ).run(
      full_name.trim(),
      phone_number || null,
      license_number || null
    );

    res.status(201).json({
      message: "Driver added",
      id: r.lastInsertRowid
    });

  } catch (e) {
    res.status(409).json({
      message: "License number already exists"
    });
  }
});
console.log("DRIVER UPDATE ROUTE REGISTERED");
app.put("/api/drivers/:id", auth, (req, res) => {
  const { full_name, phone_number, license_number } = req.body || {};
console.log("DRIVER UPDATE REQUEST RECEIVED", req.params.id);
  if (!full_name || !full_name.trim()) {
    return res.status(400).json({
      message: "Driver name is required"
    });
  }

  try {
    const result = db.prepare(`
      UPDATE drivers
      SET full_name = ?, phone_number = ?, license_number = ?
      WHERE id = ?
    `).run(
      full_name.trim(),
      phone_number || null,
      license_number || null,
      req.params.id
    );

    if (!result.changes) {
      return res.status(404).json({
        message: "Driver not found"
      });
    }

    res.json({
      message: "Driver updated successfully"
    });

  } catch (error) {
    res.status(409).json({
      message: "License number already exists"
    });
  }
});

app.delete("/api/drivers/:id", auth, adminOnly, (req, res) => {
  try {
    const result = db.prepare(
      "DELETE FROM drivers WHERE id = ?"
    ).run(req.params.id);

    if (!result.changes) {
      return res.status(404).json({
        message: "Driver not found"
      });
    }

    res.json({
      message: "Driver deleted successfully"
    });

  } catch (error) {
    console.error("Driver deletion error:", error);

    res.status(409).json({
      message: "Cannot delete this driver because they have existing fuel records"
    });
  }
  });
app.get("/api/test-route", (req, res) => {
  res.json({
    message: "API routes are working correctly"
  });
});

app.get("/api/fuel",auth,(req,res)=>{
  res.json(db.prepare(`
    SELECT
      f.*,
      v.registration_number,
      v.model,
      t.fuel_type AS fuel_type,
      d.full_name AS driver_name
    FROM fuel_records f
    JOIN vehicles v ON v.id=f.vehicle_id
    LEFT JOIN tanks t ON t.id=f.tank_id
    LEFT JOIN drivers d ON d.id=f.driver_id
    ORDER BY f.fuel_date DESC, f.id DESC
  `).all());
});
app.post("/api/fuel",auth,allowRoles("Fuel Station Operator"),(req,res)=>{
  const {vehicle_id,driver_id,tank_id,pump_station="Depot 01",fuel_date,litres,unit_price,odometer,notes}=req.body||{};
  const l=number(litres), p=number(unit_price), odo=number(odometer), vid=number(vehicle_id);
  if(!vid||!fuel_date||!Number.isFinite(l)||l<=0||!Number.isFinite(p)||p<0||!Number.isFinite(odo)||odo<0)
    return res.status(400).json({message:"Enter valid vehicle, date, litres, unit price and odometer"});
  const vehicle=db.prepare("SELECT * FROM vehicles WHERE id=?").get(vid);
  if(!vehicle)return res.status(404).json({message:"Vehicle not found"});
  if(vehicle.fuel_type && req.body.fuel_type && vehicle.fuel_type!==req.body.fuel_type)
    return res.status(400).json({message:"Fuel type does not match vehicle"});
  if(driver_id && !db.prepare("SELECT id FROM drivers WHERE id=?").get(driver_id))
    return res.status(404).json({message:"Driver not found"});
  let tank = null;
if (tank_id) {
  tank = db.prepare("SELECT * FROM tanks WHERE id=?").get(tank_id);
  if (!tank) {
    return res.status(404).json({message:"Storage tank not found"});
  }
  if (tank.fuel_type !== vehicle.fuel_type) {
    return res.status(400).json({
      message: "The selected tank fuel type does not match the vehicle fuel type."
    });
  }
}
  const previous=db.prepare("SELECT odometer FROM fuel_records WHERE vehicle_id=? ORDER BY odometer DESC LIMIT 1").get(vid);
  const audit=previous && odo<previous.odometer ? "Flagged" : "Verified";
  const transaction=db.transaction(()=>{
    const code="TXN-"+Date.now().toString().slice(-8);
    const result=db.prepare(`INSERT INTO fuel_records
      (transaction_code,vehicle_id,driver_id,tank_id,pump_station,fuel_date,litres,unit_price,cost,odometer,audit_status,notes)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(code,vid,driver_id||null,tank_id||null,pump_station,fuel_date,l,p,l*p,odo,audit,notes||null);
    if(tank_id) {
      const tank=db.prepare("SELECT current_stock FROM tanks WHERE id=?").get(tank_id);
      if(tank.current_stock<l) throw new Error("Insufficient tank stock");
      db.prepare("UPDATE tanks SET current_stock=current_stock-? WHERE id=?").run(l,tank_id);
    }
    db.prepare("UPDATE vehicles SET odometer=MAX(odometer,?) WHERE id=?").run(odo,vid);
    return result.lastInsertRowid;
  });
  try {const id=transaction();res.status(201).json({message:"Dispense recorded",id,audit_status:audit});}
  catch(e){res.status(400).json({message:e.message||"Could not save dispense"});}
});
app.put("/api/fuel/:id", auth, adminOnly, (req, res) => {
  const {vehicle_id,driver_id,tank_id,pump_station,fuel_date,litres,unit_price,odometer,notes} = req.body || {};
  const l = number(litres);
  const p = number(unit_price);
  const odo = number(odometer);
  const vid = number(vehicle_id);
  const id = number(req.params.id);
if (!Number.isInteger(id) || id <= 0 ||!Number.isInteger(vid) || vid <= 0 ||!fuel_date ||!Number.isFinite(l) || l <= 0 ||!Number.isFinite(p) || p < 0 ||!Number.isFinite(odo) || odo < 0) {
    return res.status(400).json({message: "Invalid fuel transaction details"
    });
  }
  const oldRecord = db.prepare("SELECT * FROM fuel_records WHERE id = ?").get(id);
  if (!oldRecord) {
    return res.status(404).json({message: "Fuel transaction not found"});
  }
  const vehicle = db.prepare("SELECT * FROM vehicles WHERE id = ?").get(vid);
  if (!vehicle) {return res.status(404).json({message: "Vehicle not found"});
  }
  if (driver_id && !db.prepare("SELECT id FROM drivers WHERE id = ?").get(driver_id)) {
    return res.status(404).json({message: "Driver not found"});
  }
  if (tank_id && !db.prepare("SELECT id FROM tanks WHERE id = ?").get(tank_id)) {
    return res.status(404).json({message: "Tank not found"});
  }
  try {
    const updateTransaction = db.transaction(() => {
  if (oldRecord.tank_id){db.prepare(`UPDATE tanks
    SET current_stock = current_stock + ?WHERE id = ?`).run(oldRecord.litres, oldRecord.tank_id);
      }
      if (tank_id) {const tank = db.prepare("SELECT * FROM tanks WHERE id = ?").get(tank_id);
      if (!tank || tank.current_stock < l) {
        throw new Error("Insufficient tank stock");
        }
      db.prepare(`UPDATE tanks SET current_stock = current_stock - ?WHERE id = ?`).run(l, tank_id);
      }
      db.prepare(`
        UPDATE fuel_records
        SET vehicle_id = ?,
            driver_id = ?,
            tank_id = ?,
            pump_station = ?,
            fuel_date = ?,
            litres = ?,
            unit_price = ?,
            cost = ?,
            odometer = ?,
            notes = ?
        WHERE id = ?
      `).run(
        vid,
        driver_id || null,
        tank_id || null,
        pump_station || "Depot 01",
        fuel_date,
        l,
        p,
        l * p,
        odo,
        notes || null,
        id
      );
    });
    updateTransaction();
    res.json({
      message: "Fuel dispense record updated successfully"
    });
  } catch (error) {
    res.status(400).json({
      message: error.message || "Could not update fuel record"
    });
  }
});
app.delete("/api/fuel/:id",auth,adminOnly,(req,res)=>{
  const r=db.prepare("DELETE FROM fuel_records WHERE id=?").run(req.params.id);
  if(!r.changes)return res.status(404).json({message:"Transaction not found"});
  res.json({message:"Transaction deleted"});
});
app.get("/api/tanks",auth,allowRoles("Fleet Manager","Fuel Station Operator"),(req,res)=>res.json(db.prepare("SELECT * FROM tanks ORDER BY id").all()));
app.post("/api/tanks/deliveries",auth,allowRoles("Fleet Manager","Fuel Station Operator"),(req,res)=>{
  const {tank_id,litres,unit_price,delivery_date,supplier}=req.body||{};
  const l=number(litres),p=number(unit_price);
  if(!tank_id||!delivery_date||!Number.isFinite(l)||l<=0||!Number.isFinite(p)||p<0)
    return res.status(400).json({message:"Enter valid delivery details"});
  const tank=db.prepare("SELECT * FROM tanks WHERE id=?").get(tank_id);
  if(!tank)return res.status(404).json({message:"Tank not found"});
  if(tank.current_stock+l>tank.capacity)return res.status(400).json({message:"Delivery exceeds tank capacity"});
  const tx=db.transaction(()=>{
    db.prepare("INSERT INTO tank_deliveries(tank_id,litres,unit_price,delivery_date,supplier) VALUES(?,?,?,?,?)")
      .run(tank_id,l,p,delivery_date,supplier||null);
    db.prepare("UPDATE tanks SET current_stock=current_stock+? WHERE id=?").run(l,tank_id);
  });
  tx();res.status(201).json({message:"Bulk delivery recorded"});
});
app.get("/api/dashboard",auth,(req,res)=>{
  const month=db.prepare(`SELECT COALESCE(SUM(litres),0) litres,COALESCE(SUM(cost),0) cost
    FROM fuel_records WHERE strftime('%Y-%m',fuel_date)=strftime('%Y-%m','now')`).get();
  const total=db.prepare("SELECT COUNT(*) total,SUM(CASE WHEN status='Active' THEN 1 ELSE 0 END) active,SUM(CASE WHEN status='Maintenance' THEN 1 ELSE 0 END) maintenance FROM vehicles").get();
  const today=db.prepare(`SELECT COUNT(*) count,COALESCE(SUM(litres),0) litres,COALESCE(SUM(cost),0) cost,
    SUM(CASE WHEN audit_status='Verified' THEN 1 ELSE 0 END) verified,
    SUM(CASE WHEN audit_status='Flagged' THEN 1 ELSE 0 END) flagged
    FROM fuel_records WHERE date(fuel_date)=date('now','localtime')`).get();
  const all=db.prepare("SELECT COALESCE(SUM(litres),0) litres,COALESCE(SUM(cost),0) cost FROM fuel_records").get();
  const efficiency=db.prepare(`WITH ordered AS (
    SELECT vehicle_id,litres,odometer,LAG(odometer) OVER(PARTITION BY vehicle_id ORDER BY odometer,id) previous_odo
    FROM fuel_records
  )
  SELECT SUM(odometer-previous_odo)/NULLIF(SUM(litres),0) avg FROM ordered WHERE previous_odo IS NOT NULL AND odometer>previous_odo`).get();
  const tanks=db.prepare("SELECT COALESCE(SUM(current_stock),0) stock,COALESCE(SUM(current_stock*(SELECT AVG(unit_price) FROM fuel_records)),0) value,COUNT(*) count FROM tanks").get();
  res.json({monthly_fuel:month.litres,monthly_cost:month.cost,total_fuel:all.litres,total_cost:all.cost,
    total_vehicles:total.total||0,active_fleet:total.active||0,maintenance:total.maintenance||0,
    average_efficiency:efficiency.avg?Number(efficiency.avg.toFixed(2)):null,
    today_litres:today.litres,today_cost:today.cost,today_count:today.count,
    verified:today.verified||0,flagged:today.flagged||0,tank_stock:tanks.stock,tank_count:tanks.count});
});
app.get("/api/reports/monthly",auth,(req,res)=>{
  const rows=db.prepare(`SELECT strftime('%Y-%m',fuel_date) month,ROUND(SUM(litres),2) litres,ROUND(SUM(cost),2) cost,COUNT(*) transactions
    FROM fuel_records GROUP BY strftime('%Y-%m',fuel_date) ORDER BY month DESC LIMIT 12`).all();
  res.json(rows);
});
app.get("/api/reports/efficiency",auth,(req,res)=>{
  const rows=db.prepare(`WITH x AS (
    SELECT f.vehicle_id,f.litres,f.odometer,
    LAG(f.odometer) OVER(PARTITION BY f.vehicle_id ORDER BY f.odometer,f.id) prev
    FROM fuel_records f
  )
  SELECT v.registration_number,v.model,ROUND(SUM(x.odometer-x.prev),1) distance,
    ROUND(SUM(x.litres),2) litres,
    ROUND(SUM(x.odometer-x.prev)/NULLIF(SUM(x.litres),0),2) efficiency
  FROM x JOIN vehicles v ON v.id=x.vehicle_id
  WHERE x.prev IS NOT NULL AND x.odometer>x.prev GROUP BY v.id ORDER BY efficiency DESC`).all();
  res.json(rows);
});
app.use((req,res)=>res.sendFile(path.join(__dirname,"public","index.html")));
app.listen(PORT,()=>console.log(`Pima Lita 254 running at http://localhost:${PORT}`));
