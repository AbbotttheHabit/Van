/* Preloaded residential HVAC catalog. Quantities are never preset: every item starts "not counted". */
'use strict';
const CATALOG_LOCATIONS = ['Front drawer', 'Rear drawer', 'Left cabinet', 'Right cabinet', 'Main storage area', 'Refrigerant storage', 'Tool compartment'];

function buildCatalog() {
  const out = [];
  let cat = '', loc = '';
  const C = (name, location) => { cat = name; loc = location; };
  // add(subcategory, names, unit, min, desired, extra)
  const add = (sub, names, unit, min, desired, extra) => {
    [].concat(names).forEach(name => out.push(Object.assign(
      { category: cat, subcategory: sub, name, unit: unit || 'Each', min: min ?? 1, desired: desired ?? 2, location: loc, description: '' }, extra)));
  };
  const sizes = (list, fmt) => list.map(fmt);
  const MFD = ['5', '7.5', '10', '12.5', '15', '20', '25', '30', '35', '40', '45', '50', '55', '60', '65', '70', '75', '80'];

  C('Electrical Components', 'Left cabinet');
  add('Dual run capacitors', sizes(['20', '25', '30', '35', '40', '45', '50', '55', '60', '65', '70', '75', '80'], s => `${s}/5 MFD Dual Run Capacitor`), 'Each', 2, 4);
  add('Dual run capacitors', sizes(['35', '40', '45', '50', '55', '60'], s => `${s}/7.5 MFD Dual Run Capacitor`), 'Each', 1, 2);
  add('Single run capacitors', sizes(MFD, s => `${s} MFD Single Run Capacitor`), 'Each', 1, 3);
  add('Capacitor straps', ['Capacitor Strap, Round', 'Capacitor Strap, Oval', 'Universal Capacitor Mounting Bracket']);
  add('Start capacitors', ['88-108 MFD Start Capacitor', '145-175 MFD Start Capacitor', '189-227 MFD Start Capacitor', '270-324 MFD Start Capacitor']);
  add('Hard-start kits', ['Hard-Start Kit, 1-3 Ton', 'Hard-Start Kit, 3.5-5 Ton']);
  add('Contactors', ['1-Pole 30A 24V Contactor', '1-Pole 40A 24V Contactor'], 'Each', 1, 3, { description: 'Single-pole contactor' });
  add('Contactors', ['2-Pole 30A 24V Contactor', '2-Pole 40A 24V Contactor'], 'Each', 1, 3, { description: 'Double-pole contactor' });
  add('Relays', ['SPDT 24V Control Relay', 'DPDT 24V Control Relay', 'Potential Relay', '24V Fan Relay', '24V Blower Relay', '24V Time-Delay Relay']);
  add('Transformers', ['40VA Transformer, Multi-Tap to 24V', '50VA Transformer, Multi-Tap to 24V', '75VA Transformer, Multi-Tap to 24V']);
  add('Control boards', ['Universal Furnace Control Board', 'Universal Defrost Board', 'Fan Control Board'], 'Each', 1, 1);
  add('Fuses', sizes(['3', '5'], a => `${a}A Automotive Blade Fuse`), 'Each', 5, 20, { description: 'Low-voltage board fuse' });
  add('Fuses', sizes(['30', '40', '50', '60'], a => `${a}A Cartridge Fuse (Time-Delay)`), 'Each', 2, 6);
  add('Fuses', ['Inline Fuse Holder, Blade', 'Cartridge Fuse Holder / Pullout'], 'Each', 2, 4);
  add('Disconnects', ['60A Non-Fused AC Disconnect', '60A Fused AC Disconnect'], 'Each', 1, 2, { location: 'Main storage area' });
  add('Terminals and connectors', ['1/4" Female Spade Connectors', '1/4" Male Spade Connectors', 'Insulated Butt Connectors', 'Ring and Fork Terminals', 'Piggyback Spade Adapters', 'Wire Splice Connectors, Assorted'], 'Packs', 1, 2);
  add('Wire nuts', ['Wire Nuts, Small', 'Wire Nuts, Medium', 'Wire Nuts, Large'], 'Packs', 1, 2);
  add('Wiring supplies', ['Green Grounding Screws'], 'Packs', 1, 2);
  add('Wiring supplies', ['Electrical Tape, Black'], 'Rolls', 2, 6);
  add('Wiring supplies', ['Wire Ties, 8"', 'Wire Ties, 14"'], 'Packs', 1, 2);
  add('Wire', ['18/2 Thermostat Wire', '18/5 Thermostat Wire', '18/8 Thermostat Wire'], 'Feet', 50, 250, { location: 'Main storage area' });
  add('Wire', ['18 AWG Low-Voltage Single Conductor', '14 AWG THHN High-Voltage Wire', '12 AWG THHN High-Voltage Wire', '10 AWG THHN High-Voltage Wire'], 'Feet', 25, 100, { location: 'Main storage area' });
  add('Conduit fittings', ['1/2" Liquid-Tight Conduit', '3/4" Liquid-Tight Conduit'], 'Feet', 6, 25, { location: 'Main storage area' });
  add('Conduit fittings', ['1/2" Liquid-Tight Connector', '3/4" Liquid-Tight Connector', '1/2" AC Whip', '3/4" AC Whip'], 'Each', 2, 4);

  C('Furnace Components', 'Right cabinet');
  add('Ignition', ['Hot Surface Ignitor, Universal Silicon Nitride'], 'Each', 2, 4);
  add('Ignition', ['Hot Surface Ignitor, OEM Style', 'Ignition Control Module, Universal', 'Thermocouple, 24"', 'Thermocouple, 36"', 'Pilot Assembly, Universal']);
  add('Flame sensing', ['Flame Sensor, Universal', 'Flame Sensor Rod'], 'Each', 2, 4);
  add('Pressure switches', ['Pressure Switch, Universal Adjustable'], 'Each', 1, 2, { description: 'Add each rating and part number as its own item' });
  add('Pressure switches', sizes(['-0.20', '-0.50', '-0.80', '-1.00'], r => `Pressure Switch ${r}" WC`), 'Each', 1, 1);
  add('Gas controls', ['Gas Valve, 24V Universal'], 'Each', 1, 1);
  add('Limit and safety switches', ['Rollout Switch, Manual Reset', 'High-Limit Switch', 'Auxiliary Limit Switch', 'Furnace Door Switch'], 'Each', 1, 3);
  add('Motors', ['Blower Motor 1/3 HP PSC', 'Blower Motor 1/2 HP PSC', 'Blower Motor 3/4 HP PSC', 'Inducer Motor Assembly', 'ECM Module / Replacement Motor'], 'Each', 0, 1, { location: 'Main storage area' });
  add('Motor capacitors', ['Blower Capacitor (specify MFD)', 'Inducer Capacitor (specify MFD)']);
  add('Boards and relays', ['Furnace Control Board (OEM)', 'Furnace Relay']);
  add('Burners', ['Burner', 'Burner Assembly'], 'Each', 0, 1, { location: 'Main storage area' });
  add('Gas connectors and fittings', ['1/2" Gas Flex Connector', '3/4" Gas Flex Connector'], 'Each', 1, 2);
  add('Gas connectors and fittings', ['1/2" Black Iron Nipples, Assorted', '1/2" Black Iron Elbow', '1/2" Black Iron Tee', '1/2" Black Iron Union', '1/2" Gas Shutoff Valve'], 'Each', 2, 4);

  C('Air Conditioning Components', 'Main storage area');
  add('Condenser fan motors', sizes(['1/6', '1/4', '1/3'], h => `Condenser Fan Motor ${h} HP`), 'Each', 1, 1);
  add('Fan blades', sizes(['18"', '20"', '22"', '24"'], d => `Condenser Fan Blade ${d}`), 'Each', 0, 1);
  add('Compressor components', ['Compressor Terminal Repair Kit', 'Compressor Plug Harness', 'Crankcase Heater', 'Compressor Sound Blanket'], 'Each', 0, 1);
  add('Compressor components', ['Compressor Run Capacitor (specify MFD)', 'Compressor Start Kit'], 'Each', 1, 2);
  add('Contactors and relays', ['Contactor Assembly', 'Condenser Fan Relay'], 'Each', 1, 2, { location: 'Left cabinet' });
  add('Service valves and cores', ['Schrader Caps'], 'Packs', 1, 2, { location: 'Front drawer' });
  add('Service valves and cores', ['Service Valve Caps'], 'Packs', 1, 2, { location: 'Front drawer' });
  add('Service valves and cores', ['Refrigerant Service Valve'], 'Each', 0, 1);
  add('Filter driers', ['1/4" Liquid Line Filter Drier', '3/8" Liquid Line Filter Drier', 'Bi-Flow Filter Drier 3/8"', 'Suction Line Filter Drier 3/4"', 'Suction Line Filter Drier 7/8"'], 'Each', 1, 3);
  add('Sensors', ['Coil Sensor', 'Temperature Sensor, 10K Ohm', 'Defrost Sensor'], 'Each', 1, 2, { location: 'Right cabinet' });

  C('Heat Pump Components', 'Right cabinet');
  add('Defrost', ['Defrost Control Board, Universal', 'Defrost Sensor, Heat Pump', 'Defrost Thermostat']);
  add('Reversing valves', ['Reversing Valve'], 'Each', 0, 1, { location: 'Main storage area' });
  add('Reversing valves', ['Reversing Valve Coil, 24V']);
  add('Outdoor fan', ['Heat Pump Outdoor Fan Motor', 'Heat Pump Outdoor Fan Blade'], 'Each', 0, 1, { location: 'Main storage area' });
  add('Electrical', ['Heat Pump Contactor, 2-Pole 40A', 'Auxiliary Heat Relay', 'Electric Heat Sequencer'], 'Each', 1, 2);
  add('Electric heat', sizes(['5', '10'], k => `Electric Heat Strip ${k} kW`), 'Each', 0, 1, { location: 'Main storage area' });
  add('Sensors', ['Heat Pump Temperature Sensor']);

  C('Thermostats and Controls', 'Right cabinet');
  add('Thermostats', ['Standard Thermostat', 'Programmable Thermostat', 'Wi-Fi Thermostat', 'Heat Pump Thermostat', 'Thermostat Subbase'], 'Each', 1, 2);
  add('Accessories', ['AA Thermostat Batteries', 'AAA Thermostat Batteries'], 'Packs', 1, 3, { location: 'Front drawer' });
  add('Sensors', ['Remote Temperature Sensor', 'Humidity Sensor']);
  add('Zoning', ['Zone Control Board', 'Zone Damper', 'Damper Motor'], 'Each', 0, 1);
  add('Safety switches', ['Float Switch, Inline', 'Float Switch, Drain Pan', 'Condensate Safety Switch'], 'Each', 2, 4);

  C('Refrigerant Supplies', 'Refrigerant storage');
  const use = ' Use only in equipment labeled for this refrigerant. Do not substitute or mix.';
  add('Refrigerant', 'R-410A Refrigerant', 'Pounds', 10, 25, { cyl: true, description: 'A1.' + use });
  add('Refrigerant', 'R-32 Refrigerant', 'Pounds', 5, 15, { cyl: true, description: 'A2L, mildly flammable.' + use });
  add('Refrigerant', 'R-454B Refrigerant', 'Pounds', 10, 20, { cyl: true, description: 'A2L, mildly flammable.' + use });
  add('Cylinders and recovery', ['Recovery Cylinder (empty, certified)', 'Empty Refrigerant Cylinder'], 'Each', 1, 2);
  add('Cylinders and recovery', ['Recovery Machine Filter', 'Recovery Cylinder Cap/Valve Seals'], 'Each', 2, 4);
  add('Oil', ['POE Refrigerant Oil', 'Mineral Refrigerant Oil'], 'Bottles', 1, 2);
  add('Fittings and hoses', ['1/4" Flare Fittings, Assorted', 'Refrigerant Hose Set', 'Low-Loss Hose Fittings', 'Hose Gaskets and Depressors'], 'Sets', 1, 1);
  add('Valve tools and cores', ['Schrader Valve Core Removal Tool'], 'Each', 1, 1, { location: 'Tool compartment' });
  add('Valve tools and cores', ['Schrader Valve Cores'], 'Packs', 1, 2, { location: 'Front drawer' });
  add('Valve tools and cores', ['Refrigerant Port Caps'], 'Packs', 1, 2, { location: 'Front drawer' });

  C('Copper and Refrigeration Supplies', 'Main storage area');
  const CU = ['1/4', '3/8', '1/2', '5/8', '3/4', '7/8'];
  add('Copper tubing', sizes(CU, s => `${s}" Copper Tubing`), 'Feet', 10, 50);
  add('Couplings', sizes(CU, s => `${s}" Copper Coupling`), 'Each', 3, 8, { location: 'Rear drawer' });
  add('Elbows', sizes(CU.slice(1), s => `${s}" Copper 90° Elbow`), 'Each', 3, 8, { location: 'Rear drawer' });
  add('Elbows', sizes(['3/4', '7/8'], s => `${s}" Copper 45° Elbow`), 'Each', 2, 4, { location: 'Rear drawer' });
  add('Tees', sizes(['3/8', '3/4', '7/8'], s => `${s}" Copper Tee`), 'Each', 1, 3, { location: 'Rear drawer' });
  add('Reducers', ['3/8" x 1/4" Copper Reducer', '1/2" x 3/8" Copper Reducer', '3/4" x 5/8" Copper Reducer', '7/8" x 3/4" Copper Reducer'], 'Each', 2, 4, { location: 'Rear drawer' });
  add('Caps and adapters', ['Copper Caps, Assorted', 'Copper Adapters, Assorted', 'Copper Fittings, Assorted', 'Refrigeration Access Fitting, 1/4"'], 'Each', 2, 6, { location: 'Rear drawer' });
  add('Brazing and nitrogen', ['15% Silver Brazing Rods', '0% Phos-Copper Brazing Rods'], 'Pieces', 5, 20);
  add('Brazing and nitrogen', ['Nitrogen Cylinder'], 'Each', 1, 1);
  add('Brazing and nitrogen', ['Nitrogen Regulator and Purge Hose'], 'Sets', 1, 1);

  C('Drain and Condensate Supplies', 'Rear drawer');
  const PVC = ['1/2', '3/4', '1', '1-1/4', '1-1/2', '2'];
  add('PVC pipe', sizes(PVC, s => `${s}" PVC Pipe`), 'Feet', 5, 20, { location: 'Main storage area' });
  add('PVC elbows', sizes(PVC, s => `${s}" PVC 90° Elbow`), 'Each', 3, 8);
  add('PVC elbows', sizes(['3/4', '2'], s => `${s}" PVC 45° Elbow`), 'Each', 2, 4);
  add('PVC tees', sizes(PVC, s => `${s}" PVC Tee`), 'Each', 2, 5);
  add('PVC couplings', sizes(PVC, s => `${s}" PVC Coupling`), 'Each', 2, 6);
  add('PVC reducers', ['1" x 3/4" PVC Reducer', '1-1/4" x 3/4" PVC Reducer', '2" x 1-1/2" PVC Reducer'], 'Each', 1, 3);
  add('PVC caps', sizes(PVC, s => `${s}" PVC Cap`), 'Each', 1, 3);
  add('PVC unions', sizes(['3/4', '1', '1-1/2', '2'], s => `${s}" PVC Union`), 'Each', 1, 3);
  add('Primer and cement', ['PVC Primer'], 'Cans', 1, 2);
  add('Primer and cement', ['PVC Cement (PVC Glue)'], 'Cans', 1, 2);
  add('Pumps and switches', ['Condensate Pump', 'Condensate Switch'], 'Each', 1, 2, { location: 'Main storage area' });
  add('Tubing and fittings', ['3/8" Drain Tubing', '3/8" Vinyl Tubing', '1/2" Vinyl Tubing', '3/4" Vinyl Tubing'], 'Feet', 10, 40);
  add('Tubing and fittings', ['Drain Fittings and Barbs, Assorted'], 'Each', 4, 12);
  add('Treatment', ['Drain Pan Tablets'], 'Pieces', 10, 40);

  C('Airflow and Ductwork Supplies', 'Main storage area');
  add('Flex duct', sizes(['6', '8', '10', '12', '14'], s => `${s}" Flex Duct`), 'Feet', 10, 25);
  add('Connectors and collars', sizes(['6', '8', '10', '12'], s => `${s}" Duct Connector`), 'Each', 1, 3);
  add('Connectors and collars', sizes(['6', '8', '10', '12'], s => `${s}" Takeoff Collar`), 'Each', 1, 2);
  add('Connectors and collars', sizes(['6', '8', '10', '12'], s => `${s}" Starting Collar`), 'Each', 1, 2);
  add('Sealing and fastening', ['Duct Straps'], 'Each', 10, 30);
  add('Sealing and fastening', ['Duct Tape', 'Foil Tape'], 'Rolls', 1, 3);
  add('Sealing and fastening', ['Duct Mastic'], 'Gallons', 0.5, 2);
  add('Sealing and fastening', ['Sheet Metal Screws, #8'], 'Boxes', 1, 2, { location: 'Front drawer' });
  add('Sheet metal joints', ['Drive Cleats', 'S-Cleats'], 'Pieces', 4, 12);
  add('Insulation and repair', ['Duct Insulation', 'Duct Board Repair Tape'], 'Rolls', 1, 2);
  add('Insulation and repair', ['Duct Board Repair Panel'], 'Pieces', 1, 2);
  add('Boots, grilles, registers', ['4x10 Register Boot', '4x12 Register Boot', '6x10 Register Boot', '4x10 Supply Register', '4x12 Supply Register', '14x14 Return Grille', '20x20 Return Grille'], 'Each', 1, 2);
  add('Filter racks', ['Filter Rack, 1"', 'Filter Rack, 4"'], 'Each', 0, 1);
  ['10x20x1', '12x12x1', '12x20x1', '14x20x1', '14x24x1', '14x25x1', '16x20x1', '16x24x1', '16x25x1', '18x24x1', '18x25x1', '20x20x1', '20x24x1', '20x25x1', '20x30x1', '16x25x4', '20x20x4', '20x25x4']
    .forEach(d => add('Air filters', `${d} Air Filter`, 'Each', 1, 4, { dimensions: d }));

  C('Installation and Miscellaneous Supplies', 'Front drawer');
  add('Fasteners and ties', ['Assorted Screws', 'Self-Tapping Screws 1/2"', 'Self-Tapping Screws 1"'], 'Boxes', 1, 2);
  add('Fasteners and ties', ['Zip Ties, 11"'], 'Packs', 1, 2);
  add('Sheet metal', ['Sheet Metal, Flat Stock'], 'Pieces', 1, 2, { location: 'Main storage area' });
  add('Insulation', ['3/4" Pipe Insulation', '7/8" Pipe Insulation', '3/4" Armaflex', '7/8" Armaflex'], 'Feet', 6, 24, { location: 'Main storage area' });
  add('Sealants', ['Silicone Sealant', 'Caulk', 'Spray Foam'], 'Cans', 1, 3, { location: 'Tool compartment' });
  add('Sealants', ['Thread Sealant Tape'], 'Rolls', 2, 5);
  add('Sealants', ['Pipe Dope', 'Gas Leak Detection Solution'], 'Bottles', 1, 2, { location: 'Tool compartment' });
  add('Batteries', ['9V Batteries', 'Meter and Tool Batteries, AA'], 'Packs', 1, 2);
  add('Cleaning chemicals', ['Evaporator Coil Cleaner', 'Condenser Coil Cleaner', 'Drain Cleaner', 'All-Purpose Cleaner'], 'Bottles', 1, 3, { location: 'Tool compartment' });
  add('Cleaning chemicals', ['Electrical Contact Cleaner'], 'Cans', 1, 2, { location: 'Tool compartment' });
  add('Towels and PPE', ['Microfiber Towels'], 'Pieces', 3, 10, { location: 'Tool compartment' });
  add('Towels and PPE', ['Shop Towels'], 'Rolls', 1, 4, { location: 'Tool compartment' });
  add('Towels and PPE', ['Disposable Gloves'], 'Boxes', 1, 2, { location: 'Tool compartment' });
  add('Towels and PPE', ['Safety Glasses'], 'Pieces', 1, 3, { location: 'Tool compartment' });
  add('Towels and PPE', ['Respirator Filters'], 'Sets', 1, 3, { location: 'Tool compartment' });
  add('Brushes', ['Cleaning Brushes', 'Coil Fin Brush / Comb'], 'Each', 1, 2, { location: 'Tool compartment' });
  return out;
}
