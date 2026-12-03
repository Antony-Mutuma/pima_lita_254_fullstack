const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");

const db = new Database("fuel_management.db");
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('Fleet Manager','Station Operator','System Administrator')),
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS vehicles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  registration_number TEXT UNIQUE NOT NULL,
  model TEXT NOT NULL,
  fuel_type TEXT NOT NULL,
  tank_capacity REAL DEFAULT 0,
  odometer REAL DEFAULT 0,
  status TEXT DEFAULT 'Active',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS drivers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  phone_number TEXT,
  license_number TEXT UNIQUE
);
CREATE TABLE IF NOT EXISTS tanks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  fuel_type TEXT NOT NULL,
  capacity REAL NOT NULL,
  current_stock REAL NOT NULL DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS fuel_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  transaction_code TEXT UNIQUE,
  vehicle_id INTEGER NOT NULL,
  driver_id INTEGER,
  tank_id INTEGER,
  pump_station TEXT DEFAULT 'Depot 01',
  fuel_date TEXT NOT NULL,
  litres REAL NOT NULL CHECK(litres > 0),
  unit_price REAL NOT NULL CHECK(unit_price >= 0),
  cost REAL NOT NULL CHECK(cost >= 0),
  odometer REAL NOT NULL CHECK(odometer >= 0),
  audit_status TEXT DEFAULT 'Verified',
  notes TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(vehicle_id) REFERENCES vehicles(id),
  FOREIGN KEY(driver_id) REFERENCES drivers(id),
  FOREIGN KEY(tank_id) REFERENCES tanks(id)
);
CREATE TABLE IF NOT EXISTS vehicle_flags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  vehicle_id INTEGER NOT NULL,
  reason TEXT NOT NULL,
  flagged_by INTEGER,
  flagged_at TEXT DEFAULT CURRENT_TIMESTAMP,
  resolved INTEGER DEFAULT 0,
  resolved_at TEXT,
  FOREIGN KEY (vehicle_id) REFERENCES vehicles(id),
  FOREIGN KEY (flagged_by) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS tank_deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tank_id INTEGER NOT NULL,
  litres REAL NOT NULL,
  unit_price REAL NOT NULL,
  delivery_date TEXT NOT NULL,
  supplier TEXT,
  FOREIGN KEY(tank_id) REFERENCES tanks(id)
);
`);

const userCount = db.prepare("SELECT COUNT(*) AS n FROM users").get().n;
if (!userCount) {
  const hash = bcrypt.hashSync("PimaLita254!", 10);
  db.prepare("INSERT INTO users(username,password_hash,role) VALUES(?,?,?)")
    .run("EMP-1042", hash, "System Administrator");
}
const createUser = db.prepare(`
  INSERT OR IGNORE INTO users
  (username, password_hash, role)
  VALUES (?, ?, ?)
`);
const operatorPassword = bcrypt.hashSync("Operator@123", 10);
const managerPassword = bcrypt.hashSync("Manager@123", 10);
createUser.run("operator1", operatorPassword, "Station Operator");
createUser.run("manager1", managerPassword, "Fleet Manager");


const vehicleCount = db.prepare("SELECT COUNT(*) AS n FROM vehicles").get().n;
if (!vehicleCount) {
  const insertDriver = db.prepare("INSERT INTO drivers(full_name,phone_number,license_number) VALUES(?,?,?)");
  const drivers = [
    ["Peter Kamau","0711000001","DL-PK-001"],
    ["Alex Mwangi","0711000002","DL-AM-002"],
    ["Sarah Naliaka","0711000003","DL-SN-003"],
    ["David Kiprop","0711000004","DL-DK-004"],
    ["Erick Ochieng","0711000005","DL-EO-005"]
  ];
  drivers.forEach(d => insertDriver.run(...d));

  const insertVehicle = db.prepare(`INSERT INTO vehicles
    (registration_number,model,fuel_type,tank_capacity,odometer,status)
    VALUES(?,?,?,?,?,?)`);
  const vehicles = [
    ["KBZ-412M","Isuzu FRR","Diesel",200,142500,"Active"],
    ["KDG-902A","Scania G460","Diesel",400,89420,"Active"],
    ["KCY-180P","Toyota Hilux","Petrol",80,56210,"Active"],
    ["KDE-553C","Mercedes Actros","Diesel",600,215800,"Maintenance"],
    ["KDA-789X","Nissan UD 90","Diesel",250,178350,"Active"]
  ];
  vehicles.forEach(v => insertVehicle.run(...v));

  
const insertTank = db.prepare(`
  INSERT INTO tanks (name, fuel_type, capacity, current_stock)
  SELECT ?, ?, ?, ?
  WHERE NOT EXISTS (
    SELECT 1 FROM tanks WHERE name = ?
  )
`);

insertTank.run(
  "Tank 1: Heavy Diesel", "Diesel", 50000, 39000,
  "Tank 1: Heavy Diesel"
);

insertTank.run(
  "Tank 2: Unleaded Petrol", "Petrol", 30000, 13500,
  "Tank 2: Unleaded Petrol"
);

insertTank.run(
  "Tank 3: Generator Reserve", "Diesel", 10000, 2200,
  "Tank 3: Generator Reserve"
);

  const insertFuel = db.prepare(`INSERT INTO fuel_records
    (transaction_code,vehicle_id,driver_id,tank_id,pump_station,fuel_date,litres,unit_price,cost,odometer,audit_status)
    VALUES(?,?,?,?,?,?,?,?,?,?,?)`);
  const now = new Date();
  const date = (daysAgo, time) => {
    const d = new Date(now); d.setDate(d.getDate()-daysAgo);
    return d.toISOString().slice(0,10) + "T" + time;
  };
  const rows = [
    ["TXN-1045",1,1,1,"Pump 1 (Depot 01)",date(0,"14:22:00"),110.5,140,15470,142500,"Verified"],
    ["TXN-1044",2,2,1,"Pump 2 (Depot 01)",date(0,"13:05:00"),245,140,34300,89420,"Verified"],
    ["TXN-1043",3,3,2,"Pump 3 (Depot 01)",date(0,"11:40:00"),62.8,150,9420,56210,"Verified"],
    ["TXN-1042",4,4,1,"Pump 1 (Depot 01)",date(0,"09:15:00"),310,140,43400,215800,"Flagged"]
  ];
  rows.forEach(r => insertFuel.run(...r));
}

module.exports = db;
