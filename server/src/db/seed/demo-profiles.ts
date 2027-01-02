/** Sample businesses for the three companies. People, firms and figures are fictional. */
export interface Profile {
  domain: string; phone: string; seed: number; branch: [string, string]
  people: [name: string, department: string, designation: string, salary: number][]
  logins: Record<string, string>
  customers: [name: string, type: string, city: string, creditDays: number][]
  vendors: [name: string, type: string, category: string, rating: number][]
  /** Monthly sales, GST rate and cost shares: material, wages, outside work, power, overheads. */
  sales: number; gst: number; mix: [number, number, number, number, number]; office: number; loan: number; product: string[]
  capital: number; reserves: number; plant: number; notice: [string, string]
}

export const PROFILES: Record<string, Profile> = {
  construction: {
    domain: 'njinfra', phone: '60', seed: 20260401, branch: ['Ahmedabad Office', 'Ahmedabad'],
    people: [
      ['Jigna Mehta', 'Management', 'Director', 380000], ['Harshad Vekariya', 'Projects', 'General Manager', 240000], ['Foram Shah', 'Accounts & Finance', 'Accounts Manager', 125000], ['Nidhi Raval', 'Human Resources', 'HR Manager', 98000], ['Manish Dobariya', 'Procurement', 'Purchase Manager', 118000], ['Ketan Solanki', 'Projects', 'Project Manager', 165000], ['Priyanka Dave', 'Projects', 'Project Manager', 162000],
      ['Darshan Makwana', 'Projects', 'Site Engineer', 62000], ['Krupali Joshi', 'Projects', 'Site Engineer', 58000], ['Yash Gohil', 'Projects', 'Site Engineer', 54000], ['Sneha Trivedi', 'Projects', 'Planning Engineer', 72000], ['Amit Kothari', 'Engineering', 'Estimation Engineer', 78000], ['Pooja Nathwani', 'Accounts & Finance', 'Accountant', 42000], ['Jignesh Parekh', 'Accounts & Finance', 'Accountant', 46000],
      ['Vijay Kansagara', 'Stores', 'Store Manager', 64000], ['Tejal Oza', 'Quality & Safety', 'Quality Engineer', 68000], ['Kalpesh Ajmera', 'Plant & Machinery', 'Plant Manager', 92000], ['Urvi Desai', 'Business Development', 'Business Development Manager', 112000], ['Sagar Bhalodia', 'Projects', 'Site Supervisor', 34000], ['Alpa Kanani', 'Human Resources', 'HR Manager', 38000], ['Rohan Sarvaiya', 'Projects', 'Site Engineer', 50000],
    ],
    logins: { 'Company Admin': 'Harshad Vekariya', 'Company Director': 'Jigna Mehta', 'Project Manager': 'Ketan Solanki', 'Site Engineer': 'Darshan Makwana', 'Accounts Manager': 'Foram Shah', Accountant: 'Pooja Nathwani', 'Sales Manager': 'Urvi Desai', 'Purchase Manager': 'Manish Dobariya', 'HR Manager': 'Nidhi Raval', 'Store Manager': 'Vijay Kansagara', Employee: 'Jignesh Parekh' },
    customers: [['Saurashtra Realty Developers', 'Private', 'Rajkot', 45], ['Kathiawar Logistics', 'Industrial', 'Rajkot', 30], ['Regional Roads Authority', 'Government', 'Jamnagar', 60], ['Greenfield Habitat', 'Private', 'Rajkot', 45], ['Precision Auto Components', 'Industrial', 'Sanand', 30], ['District Water Utility', 'PSU', 'Surendranagar', 60]],
    vendors: [['Shree Cement Traders', 'Supplier', 'Materials', 4.4], ['Western TMT & Steel', 'Supplier', 'Materials', 4.6], ['Girnar Stone Quarry', 'Supplier', 'Materials', 4.1], ['Patel RCC Contractors', 'Contractor', 'Contractors', 4.2], ['HeavyLift Equipment Hire', 'Service Provider', 'Services', 4.3], ['Saurashtra Transport Co.', 'Transporter', 'Transport', 3.9]],
    sales: 41e6, gst: 18, mix: [0.44, 0.12, 0.17, 0.06, 0.04], office: 31e5, loan: 9e5, product: ['Commercial complex, running bill', 'Warehouse, running bill', 'Road package, running bill', 'Township towers, running bill'], capital: 11e7, reserves: 3.2e7, plant: 7.4e7,
    notice: ['Travel claims close on the 25th', 'Claims sent after the 25th are paid with the next month. Attach every bill.'],
  },
  food: {
    domain: 'snackeat', phone: '61', seed: 711, branch: ['Ahmedabad Depot', 'Ahmedabad'],
    people: [
      ['Mital Sorathiya', 'Management', 'Director', 260000], ['Ashwin Gajera', 'Production', 'Factory Manager', 128000], ['Komal Ranpara', 'Accounts & Finance', 'Accounts Manager', 84000], ['Dhaval Hirpara', 'Procurement', 'Purchase Manager', 76000], ['Sonal Vachhani', 'Quality & Safety', 'Quality Engineer', 58000], ['Jayesh Timbadiya', 'Stores', 'Store Manager', 46000], ['Nisha Raiyani', 'Sales & Distribution', 'Sales Manager', 92000],
      ['Hiren Ladani', 'Production', 'Production Supervisor', 38000], ['Bina Kakadiya', 'Production', 'Production Supervisor', 36000], ['Rakesh Dhameliya', 'Sales & Distribution', 'Sales Executive', 32000], ['Vaishali Gondaliya', 'Sales & Distribution', 'Sales Executive', 31000], ['Parth Asodariya', 'Accounts & Finance', 'Accountant', 34000], ['Mukta Bhanderi', 'Product Development', 'Product Developer', 62000], ['Girish Padsala', 'Maintenance', 'Maintenance Technician', 30000],
    ],
    logins: { 'Company Admin': 'Ashwin Gajera', 'Accounts Manager': 'Komal Ranpara', Accountant: 'Parth Asodariya', 'Sales Manager': 'Nisha Raiyani', 'Purchase Manager': 'Dhaval Hirpara', 'Store Manager': 'Jayesh Timbadiya', Employee: 'Rakesh Dhameliya' },
    customers: [['Rangilo Distributors', 'Distributor', 'Rajkot', 21], ['Sorath Super Stockist', 'Distributor', 'Junagadh', 30], ['City Basket Retail', 'Modern Trade', 'Ahmedabad', 45], ['Namkeen Junction', 'Retailer', 'Surat', 15], ['Highway Food Plaza', 'Retailer', 'Bharuch', 15], ['Marwar Agencies', 'Distributor', 'Udaipur', 30]],
    vendors: [['Saurashtra Agro Mills', 'Supplier', 'Raw Material', 4.5], ['Tirumala Edible Oils', 'Supplier', 'Raw Material', 4.2], ['Masala House', 'Supplier', 'Raw Material', 4.4], ['FlexiPack Films', 'Supplier', 'Packaging', 4.1], ['Carton Craft', 'Supplier', 'Packaging', 3.9], ['Swift Cold Movers', 'Transporter', 'Transport', 4.0]],
    sales: 142e5, gst: 5, mix: [0.57, 0.085, 0.045, 0.04, 0.035], office: 118e4, loan: 26e4, product: ['Sev and gathiya range', 'Potato wafers range', 'Corn puffs range', 'Festive gift packs'], capital: 3.5e7, reserves: 1.4e7, plant: 2.6e7,
    notice: ['Line 2 deep clean on Sunday', 'Frying line 2 stays shut from 7 AM. Hygiene crew to report at the south gate.'],
  },
  furniture: {
    domain: 'njfurniture', phone: '62', seed: 922, branch: ['Surat Showroom', 'Surat'],
    people: [
      ['Tushar Kamani', 'Management', 'Director', 220000], ['Rupal Sojitra', 'Production', 'Factory Manager', 104000], ['Nayan Vasani', 'Accounts & Finance', 'Accounts Manager', 72000], ['Hemali Dudhat', 'Procurement', 'Purchase Manager', 64000], ['Bhargav Limbani', 'Product Development', 'Product Developer', 70000], ['Ramila Gohel', 'Stores', 'Store Manager', 40000], ['Keyur Sabhaya', 'Sales & Distribution', 'Sales Manager', 82000],
      ['Ishwar Suthar', 'Production', 'Production Supervisor', 42000], ['Lalji Mistry', 'Production', 'Production Supervisor', 40000], ['Avani Khunt', 'Sales & Distribution', 'Sales Executive', 30000], ['Milan Savani', 'Accounts & Finance', 'Accountant', 32000], ['Shilpa Ramani', 'Quality & Safety', 'Quality Engineer', 48000],
    ],
    logins: { 'Company Admin': 'Rupal Sojitra', 'Accounts Manager': 'Nayan Vasani', Accountant: 'Milan Savani', 'Sales Manager': 'Keyur Sabhaya', 'Purchase Manager': 'Hemali Dudhat', 'Store Manager': 'Ramila Gohel', Employee: 'Avani Khunt' },
    customers: [['Urban Nest Interiors', 'Dealer', 'Surat', 30], ['Gokul Furniture Mart', 'Dealer', 'Rajkot', 30], ['Blue Lagoon Hotels', 'Private', 'Diu', 45], ['Brightpath School', 'Private', 'Morbi', 45], ['WorkHive Offices', 'Private', 'Ahmedabad', 30]],
    vendors: [['Gir Plywood Depot', 'Supplier', 'Raw Material', 4.3], ['Kutch Timber Works', 'Supplier', 'Raw Material', 4.0], ['Hinge & Handle Co.', 'Supplier', 'Hardware', 4.5], ['ColourTop Laminates', 'Supplier', 'Raw Material', 4.2], ['Shine Polish Works', 'Contractor', 'Job Work', 3.8]],
    sales: 78e5, gst: 18, mix: [0.49, 0.13, 0.06, 0.03, 0.04], office: 92e4, loan: 14e4, product: ['Modular office workstations', 'Bedroom sets for dealers', 'Classroom furniture', 'Hotel room furniture package'], capital: 2.2e7, reserves: 0.6e7, plant: 1.5e7,
    notice: ['New finish samples in the showroom', 'The Surat showroom now displays the suede laminate range. Sales team, please update quotations.'],
  },
}
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
