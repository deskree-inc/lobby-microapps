// 47 made-up invoices as invoicing tools and Word templates print them. For layouts.test.mjs.
export const plus = (iso, n) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);
export const cases = [];
const C = (name, text, told, truth, bad) => cases.push({ name, text, told, truth, bad });

// ---------- English
C("uk1 xero", `TAX INVOICE | Invoice Date | Thornbury Joinery Ltd
3 Nov 2026 | Unit 5 Brook Trading Estate
Marlowe Interiors Limited | Invoice Number | BRISTOL
22 Queen Square | INV-0872 | BS34 5TQ
BRISTOL | Reference | UNITED KINGDOM
BS1 4ND | PO 7781
UNITED KINGDOM | VAT Number
123456789
Description | Quantity | Unit Price | VAT | Amount GBP
Oak shelving, supply and fit | 1.00 | 1,850.00 | 20% | 1,850.00
Making good | 6.00 | 45.00 | 20% | 270.00
Subtotal | 2,120.00
TOTAL VAT 20% | 424.00
TOTAL GBP | 2,544.00
Due Date: 3 Dec 2026
Account name Thornbury Joinery Ltd, please quote the invoice number
PAYMENT ADVICE | Customer | Marlowe Interiors Limited
Invoice Number | INV-0872
To: Thornbury Joinery Ltd | Amount Due | 2,544.00
Due Date | 3 Dec 2026
Amount Enclosed
Enter the amount you are paying above`, { w: ["Thornbury Joinery Ltd", "Marlowe Interiors Limited", "INV-0872"], a: ["2544.00", "Amount Due | 2,544.00"], i: ["2026-11-03", "3 Nov 2026 | Unit 5 Brook Trading Estate"], d: ["2026-12-03", "Due Date: 3 Dec 2026"] }, [2544, "GBP", "2026-12-03"],
{ net: { a: ["2120.00", "Subtotal | 2,120.00"] }, vat: { a: ["424.00", "TOTAL VAT 20% | 424.00"] }, dueIssued: { d: ["2026-11-03", "3 Nov 2026 | Unit 5 Brook Trading Estate"] } });

C("uk2 cis", `Invoice
Dean Hallworth Plastering
Invoice no: 0316
Date: 27/11/2026
To: Copperfield Homes Ltd
Plot 14 & 15, skim coat throughout
Labour | £2,400.00
Materials | £380.00
Total before deductions | £2,780.00
Less CIS deduction @ 20% (labour only) | £480.00
Amount payable | £2,300.00
Domestic reverse charge applies - customer to account to HMRC for VAT of £556.00
Terms: 14 days from date of invoice
Sort code 00-00-00 Acc 00000000`, { w: ["Dean Hallworth Plastering", "Copperfield Homes Ltd", "0316"], a: ["2300.00", "Amount payable | £2,300.00"], i: ["2026-11-27", "Date: 27/11/2026"], n: ["14", "Terms: 14 days from date of invoice"] }, [2300, "GBP", "2026-12-11"],
{ gross: { a: ["2780.00", "Total before deductions | £2,780.00"] }, cisPaid: { p: "Less CIS deduction @ 20% (labour only) | £480.00" }, vat: { a: ["556.00", "Domestic reverse charge applies - customer to account to HMRC for VAT of £556.00"] } });

C("uk3 word stacked", `ROSALIND PEAKE
Copywriter & Editor
INVOICE
Bill To:
Tessellate Media Ltd
Invoice #
RP-118
Date
1st December 2026
Payment due
31st December 2026
Website copy, 8 pages
£960.00
Product descriptions
£240.00
Total
£1,200.00
I am not VAT registered.
Please make sure this is paid by the date above.
Thanks for your custom!`, { w: ["ROSALIND PEAKE", "Tessellate Media Ltd", "RP-118"], a: ["1200.00", "£1,200.00"], i: ["2026-12-01", "1st December 2026"], d: ["2026-12-31", "31st December 2026"] }, [1200, "GBP", "2026-12-31"],
{ line: { a: ["960.00", "£960.00"] }, paidTerms: { p: "Please make sure this is paid by the date above." }, dueIssued: { d: ["2026-12-01", "1st December 2026"] } });

C("uk4 freeagent part-paid", `Invoice 2026-044 | Quillfeather Web
Issued 16 October 2026 | 8 Rope Walk, Falmouth
Billed to Penhallow Boats Ltd
Quantity | Details | Unit Price (£) | Net Subtotal (£)
12 Hours | Booking form changes | 65.00 | 780.00
1 | Hosting, October to December 2026 | 90.00 | 90.00
Net Total | 870.00
VAT | 174.00
GBP Total | £1,044.00
Paid to date | £400.00
Amount outstanding | £644.00
Payment terms: 30 days. Due on 15 November 2026.
Bank Transfer to Quillfeather Web`, { w: ["Quillfeather Web", "Penhallow Boats Ltd", "2026-044"], a: ["644.00", "Amount outstanding | £644.00"], i: ["2026-10-16", "Issued 16 October 2026 | 8 Rope Walk, Falmouth"], d: ["2026-11-15", "Payment terms: 30 days. Due on 15 November 2026."], n: ["30", "Payment terms: 30 days. Due on 15 November 2026."], p: "Paid to date | £400.00" }, [644, "GBP", "2026-11-15"],
{ total: { a: ["1044.00", "GBP Total | £1,044.00"] }, totalNoPay: { a: ["1044.00", "GBP Total | £1,044.00"], p: undefined }, net: { a: ["870.00", "Net Total | 870.00"], p: undefined } });

C("uk5 paid stamp", `Bramble & Finch Catering | Sales Invoice
Invoice number SI-5530
Invoice date 09 Oct 2026
Customer: The Wetherby Trust
Buffet lunch for 40 | 40 | 14.50 | 580.00
Total excl. VAT | £580.00
VAT @ 20% | £116.00
Total incl. VAT | £696.00
Due 23 Oct 2026
Settled by BACS 21 Oct 2026 - with thanks`, { w: ["Bramble & Finch Catering", "The Wetherby Trust", "SI-5530"], a: ["696.00", "Total incl. VAT | £696.00"], i: ["2026-10-09", "Invoice date 09 Oct 2026"], d: ["2026-10-23", "Due 23 Oct 2026"], p: "Settled by BACS 21 Oct 2026 - with thanks" }, [696, "GBP", "2026-10-23", "paid"],
{ leftOut: { p: undefined } });

C("uk6 discount terms", `Kestrel Print Services
INVOICE K/20931 | Tax point 30/09/2026
Invoice to: Oakapple Theatre Company | Your order OT-55 of 14/09/2026
500 programmes, A5, 24pp | 612.00
200 posters A3 | 148.00
Goods total | 760.00
VAT at 20.0% | 152.00
Invoice total £ | 912.00
2.5% discount may be taken if settled within 7 days: £889.20
Strictly 30 days net from tax point`, { w: ["Kestrel Print Services", "Oakapple Theatre Company", "K/20931"], a: ["912.00", "Invoice total £ | 912.00"], i: ["2026-09-30", "INVOICE K/20931 | Tax point 30/09/2026"], n: ["30", "Strictly 30 days net from tax point"] }, [912, "GBP", "2026-10-30"],
{ discounted: { a: ["889.20", "2.5% discount may be taken if settled within 7 days: £889.20"] }, sevenDays: { n: ["7", "2.5% discount may be taken if settled within 7 days: £889.20"] }, order: { i: ["2026-09-14", "Invoice to: Oakapple Theatre Company | Your order OT-55 of 14/09/2026"] }, discPaid: { p: "2.5% discount may be taken if settled within 7 days: £889.20" } });

C("us1 quickbooks", `Larkspur Landscape LLC
410 Birch St, Boise, ID 83702
INVOICE
BILL TO | INVOICE | 3387
Tamarack Dental Group | DATE | 11/16/2026
TERMS | Net 30
DUE DATE | 12/16/2026
DATE | ACTIVITY | QTY | RATE | AMOUNT
11/13/2026 | Fall cleanup | 1 | 850.00 | 850.00
11/14/2026 | Irrigation blowout | 2 | 95.00 | 190.00
SUBTOTAL | 1,040.00
TAX (6%) | 62.40
TOTAL | 1,102.40
PAYMENT | 300.00
BALANCE DUE | $802.40`, { w: ["Larkspur Landscape LLC", "Tamarack Dental Group", "3387"], a: ["802.40", "BALANCE DUE | $802.40"], i: ["2026-11-16", "Tamarack Dental Group | DATE | 11/16/2026"], d: ["2026-12-16", "DUE DATE | 12/16/2026"], n: ["30", "TERMS | Net 30"], p: "PAYMENT | 300.00" }, [802.4, ["$", "USD"], "2026-12-16"],
{ total: { a: ["1102.40", "TOTAL | 1,102.40"], p: undefined }, subtotal: { a: ["1040.00", "SUBTOTAL | 1,040.00"], p: undefined }, eur: { c: "CAD" }, svc: { d: ["2026-11-13", "11/13/2026 | Fall cleanup | 1 | 850.00 | 850.00"], n: undefined } });

C("us2 stripe", `Invoice
Invoice number | 7F3A91C2-0009
Date of issue | December 2, 2026
Date due | January 1, 2027
Northbeam Analytics, Inc. | Bill to
548 Market Street | Cobalt Ridge Partners
San Francisco, California 94104 | 90 State Street
United States | Albany, New York 12207
$4,350.00 USD due January 1, 2027
Pay online
Description | Qty | Unit price | Amount
Dashboard retainer | 1 | $4,000.00 | $4,000.00
Dec 1 – Dec 31, 2026
Extra seats | 7 | $50.00 | $350.00
Subtotal | $4,350.00
Total | $4,350.00
Amount due | $4,350.00 USD
7F3A91C2-0009 · $4,350.00 USD due January 1, 2027 | Page 1 of 1`, { w: ["Northbeam Analytics, Inc.", "Cobalt Ridge Partners", "7F3A91C2-0009"], a: ["4350.00", "Amount due | $4,350.00 USD"], i: ["2026-12-02", "Date of issue | December 2, 2026"], d: ["2027-01-01", "Date due | January 1, 2027"] }, [4350, "USD", "2027-01-01"],
{ line: { a: ["4000.00", "Dashboard retainer | 1 | $4,000.00 | $4,000.00"] }, period: { d: ["2026-12-31", "Dec 1 – Dec 31, 2026"] }, cad: { c: "CAD" } });

C("us3 freelancer receipt", `JONAH WEXLER PHOTOGRAPHY
Invoice No. 2026-61
Issued: Nov 5, 2026
Client: Marigold Events Co.
Event photography (Oct 31, 2026) ........ $1,800.00
Second shooter ........ $450.00
Travel ........ $75.00
Subtotal ........ $2,325.00
Retainer received Sep 12, 2026 ........ ($900.00)
Balance ........ $1,425.00
Payment is due upon receipt. A 1.5% monthly fee applies to balances unpaid after 30 days.`, { w: ["JONAH WEXLER PHOTOGRAPHY", "Marigold Events Co.", "2026-61"], a: ["1425.00", "Balance ........ $1,425.00"], i: ["2026-11-05", "Issued: Nov 5, 2026"], n: ["0", "Payment is due upon receipt. A 1.5% monthly fee applies to balances unpaid after 30 days."], p: "Retainer received Sep 12, 2026 ........ ($900.00)" }, [1425, ["$", "USD"], "2026-11-05"],
{ subtotal: { a: ["2325.00", "Subtotal ........ $2,325.00"] }, days30: { n: ["30", "Payment is due upon receipt. A 1.5% monthly fee applies to balances unpaid after 30 days."] }, retainer: { a: ["900.00", "Retainer received Sep 12, 2026 ........ ($900.00)"], p: undefined } });

C("us4 square merged", `Invoice #000147 | Amount due
Issue date: Oct 20, 2026 | $1,284.38
Due: Nov 3, 2026
Prairie Sound Rentals
Customer | Invoice Details | Payment
Hollis Whitcomb | PDF created December 1, 2026 | Due November 3, 2026
Brightwater Chapel | Service date October 17, 2026 | $1,284.38
Items | Quantity | Price | Amount
PA system, weekend | 1 | $950.00 | $950.00
Wireless mics | 4 | $60.00 | $240.00
Subtotal | $1,190.00
Sales Tax 7.932% | $94.38
Total Due | $1,284.38`, { w: ["Prairie Sound Rentals", "Brightwater Chapel", "000147"], a: ["1284.38", "Total Due | $1,284.38"], i: ["2026-10-20", "Issue date: Oct 20, 2026 | $1,284.38"], d: ["2026-11-03", "Due: Nov 3, 2026"] }, [1284.38, ["$", "USD"], "2026-11-03"],
{ subtotal: { a: ["1190.00", "Subtotal | $1,190.00"] }, created: { d: ["2026-12-01", "Hollis Whitcomb | PDF created December 1, 2026 | Due November 3, 2026"] }, service: { d: ["2026-10-17", "Brightwater Chapel | Service date October 17, 2026 | $1,284.38"] } });

C("us5 paid card", `Juniper & Slate Design
Invoice 1190
Invoice Date: 10/28/2026
Payment Due: 11/27/2026
Bill To: Kiteworks Bakery
Menu redesign | $640.00
Print files | $110.00
Total: $750.00
Payment on October 30, 2026 using a credit card: $750.00
Amount Due (USD): $0.00`, { w: ["Juniper & Slate Design", "Kiteworks Bakery", "1190"], a: ["750.00", "Total: $750.00"], i: ["2026-10-28", "Invoice Date: 10/28/2026"], d: ["2026-11-27", "Payment Due: 11/27/2026"], p: "Payment on October 30, 2026 using a credit card: $750.00" }, [750, "USD", "2026-11-27", "paid"],
{ leftOut: { p: undefined }, zero: { p: undefined, a: ["0.00", "Amount Due (USD): $0.00"] } });

C("us6 milestones", `Ferrous Labs LLC — Invoice FL-0230
Prepared for: Alderpoint Medical
Invoice date: 2026-11-20
Due date: 2026-12-20
Project fee | $18,000.00
Milestone 2 of 3 (this invoice) | $6,000.00
Expenses | $212.50
Total this invoice | $6,212.50
Previously invoiced | $6,000.00
Remaining after this invoice | $6,000.00
Remit to Ferrous Labs LLC`, { w: ["Ferrous Labs LLC", "Alderpoint Medical", "FL-0230"], a: ["6212.50", "Total this invoice | $6,212.50"], i: ["2026-11-20", "Invoice date: 2026-11-20"], d: ["2026-12-20", "Due date: 2026-12-20"] }, [6212.5, ["$", "USD"], "2026-12-20"],
{ project: { a: ["18000.00", "Project fee | $18,000.00"] }, remaining: { a: ["6000.00", "Remaining after this invoice | $6,000.00"] }, prevPaid: { p: "Previously invoiced | $6,000.00" } });

C("us7 harvest", `Invoice
From | Sable Creek Consulting
Invoice ID | SC-0091
Issue Date | 11/30/2026
Due Date | 12/15/2026 (Net 15)
Subject | November advisory
Invoice For | Ironwood Capital
Item Type | Description | Quantity | Unit Price | Amount
Service | Strategy sessions | 14.50 | $210.00 | $3,045.00
Product | Research reports | 2.00 | $125.00 | $250.00
Subtotal | $3,295.00
Discount (10%) | -$329.50
Amount Due | $2,965.50`, { w: ["Sable Creek Consulting", "Ironwood Capital", "SC-0091"], a: ["2965.50", "Amount Due | $2,965.50"], i: ["2026-11-30", "Issue Date | 11/30/2026"], d: ["2026-12-15", "Due Date | 12/15/2026 (Net 15)"], n: ["15", "Due Date | 12/15/2026 (Net 15)"] }, [2965.5, ["$", "USD"], "2026-12-15"],
{ subtotal: { a: ["3295.00", "Subtotal | $3,295.00"] }, discPaid: { p: "Discount (10%) | -$329.50" }, dueIssued: { d: ["2026-11-30", "Issue Date | 11/30/2026"], n: undefined } });

C("au1", `TAX INVOICE
Coolabah Electrical Pty Ltd
ABN 00 000 000 000
Invoice No: 10452 | Date: 18/11/2026
To: Banksia Café, 3 Marine Pde, Cottesloe WA
Replace switchboard | $1,450.00
Safety certificate | $120.00
Total ex GST | $1,570.00
GST | $157.00
TOTAL inc GST | $1,727.00
Please pay within 7 days
Direct deposit: BSB 000-000 Account 00000000`, { w: ["Coolabah Electrical Pty Ltd", "Banksia Café", "10452"], a: ["1727.00", "TOTAL inc GST | $1,727.00"], i: ["2026-11-18", "Invoice No: 10452 | Date: 18/11/2026"], n: ["7", "Please pay within 7 days"] }, [1727, ["$", "AUD"], "2026-11-25"],
{ exGst: { a: ["1570.00", "Total ex GST | $1,570.00"] }, gst: { a: ["157.00", "GST | $157.00"] }, usd: { c: "USD" }, terms: { p: "Please pay within 7 days" } });

C("au2 myob", `Wattlebird Training | Tax Invoice
Invoice number | 00000718 | Issue date | 25/11/2026
Due date | 09/12/2026
Bill to | Gumnut Early Learning Inc
First aid course (12 people) | 12 | 95.00 | GST | 1,254.00
Workbooks | 12 | 10.00 | FRE | 120.00
Subtotal (inc. GST) | $1,374.00
GST included | $114.00
Total Amount (inc. GST) | $1,374.00
Total paid | $0.00
Balance due | $1,374.00
How to pay | Due 09 Dec 2026
BPAY | Mail`, { w: ["Wattlebird Training", "Gumnut Early Learning Inc", "00000718"], a: ["1374.00", "Balance due | $1,374.00"], i: ["2026-11-25", "Invoice number | 00000718 | Issue date | 25/11/2026"], d: ["2026-12-09", "Due date | 09/12/2026"] }, [1374, ["$", "AUD"], "2026-12-09"],
{ gst: { a: ["114.00", "GST included | $114.00"] }, zeroPaid: { p: "Total paid | $0.00" }, line: { a: ["1254.00", "First aid course (12 people) | 12 | 95.00 | GST | 1,254.00"] }, mdy: { d: ["2026-09-12", "Due date | 09/12/2026"] } });

C("ca1 wave", `INVOICE
Maple Row Bookkeeping
Ottawa, Ontario
Canada
BILL TO | Invoice Number: 402
Riverside Yoga Studio | Invoice Date: November 24, 2026
Payment Due: December 24, 2026
Amount Due (CAD): $847.50
Items | Quantity | Price | Amount
Monthly bookkeeping | 1 | $600.00 | $600.00
HST filing | 1 | $150.00 | $150.00
Subtotal: | $750.00
HST 13% (000000000RT0001): | $97.50
Total: | $847.50
Amount Due (CAD): | $847.50`, { w: ["Maple Row Bookkeeping", "Riverside Yoga Studio", "402"], a: ["847.50", "Amount Due (CAD): | $847.50"], i: ["2026-11-24", "Riverside Yoga Studio | Invoice Date: November 24, 2026"], d: ["2026-12-24", "Payment Due: December 24, 2026"] }, [847.5, "CAD", "2026-12-24"],
{ usd: { c: "USD" }, subtotal: { a: ["750.00", "Subtotal: | $750.00"] }, line: { a: ["600.00", "Monthly bookkeeping | 1 | $600.00 | $600.00"] } });

C("ca2 freshbooks partial", `Tundra Pixel Inc.
Billed To | Date of Issue | Invoice Number | Amount Due (CAD)
Snowberry Foods | 2026-10-05 | 0000229 | $1,695.00
Due Date
2026-11-04
Description | Rate | Qty | Line Total
Packaging design | $2,500.00 | 1 | $2,500.00
Subtotal | 2,500.00
GST (5%) | 125.00
QST (9.975%) | 249.38
Total | 2,874.38
Amount Paid | 1,179.38
Amount Due (CAD) | $1,695.00`, { w: ["Tundra Pixel Inc.", "Snowberry Foods", "0000229"], a: ["1695.00", "Amount Due (CAD) | $1,695.00"], i: ["2026-10-05", "Snowberry Foods | 2026-10-05 | 0000229 | $1,695.00"], d: ["2026-11-04", "2026-11-04"], p: "Amount Paid | 1,179.38" }, [1695, "CAD", "2026-11-04"],
{ total: { a: ["2874.38", "Total | 2,874.38"], p: undefined }, paidAmt: { a: ["1179.38", "Amount Paid | 1,179.38"], p: undefined }, dueIssued: { d: ["2026-10-05", "Snowberry Foods | 2026-10-05 | 0000229 | $1,695.00"] } });

C("in1 zoho", `TAX INVOICE
Saffron Stack Technologies
Bengaluru Karnataka 560038 India
GSTIN 29AAAAA0000A1Z5
# | : INV-000386 | Place Of Supply | : Maharashtra (27)
Invoice Date | : 28/11/2026
Terms | : Net 15
Due Date | : 13/12/2026
Bill To
Monsoon Retail Pvt Ltd
# | Item & Description | HSN/SAC | Qty | Rate | IGST % | Amt | Amount
1 | App maintenance, Nov | 998313 | 1.00 | 1,25,000.00 | 18% | 22,500.00 | 1,25,000.00
Sub Total | 1,25,000.00
IGST18 (18%) | 22,500.00
Total | ₹1,47,500.00
Balance Due | ₹1,47,500.00
Total In Words
Indian Rupee One Lakh Forty-Seven Thousand Five Hundred Only`, { w: ["Saffron Stack Technologies", "Monsoon Retail Pvt Ltd", "INV-000386"], a: ["147500.00", "Balance Due | ₹1,47,500.00"], i: ["2026-11-28", "Invoice Date | : 28/11/2026"], d: ["2026-12-13", "Due Date | : 13/12/2026"], n: ["15", "Terms | : Net 15"] }, [147500, "INR", "2026-12-13"],
{ sub: { a: ["125000.00", "Sub Total | 1,25,000.00"] }, igst: { a: ["22500.00", "IGST18 (18%) | 22,500.00"] }, usd: { c: "USD" } });

C("in2 tds advance", `Meera Krishnan, Architect
Invoice No. MK/26-27/019 | Dated 10-Nov-2026
Client: Lotus Heights Developers LLP
Stage III fees | Rs. 3,00,000.00
Add: CGST 9% | Rs. 27,000.00
Add: SGST 9% | Rs. 27,000.00
Gross Total | Rs. 3,54,000.00
Less: Advance recd. vide NEFT dt. 02-Nov-2026 | Rs. 1,00,000.00
Net Payable | Rs. 2,54,000.00
Payment within 21 days of the invoice date. TDS to be deducted u/s 194J.
For Meera Krishnan | Authorised Signatory`, { w: ["Meera Krishnan, Architect", "Lotus Heights Developers LLP", "MK/26-27/019"], a: ["254000.00", "Net Payable | Rs. 2,54,000.00"], i: ["2026-11-10", "Invoice No. MK/26-27/019 | Dated 10-Nov-2026"], n: ["21", "Payment within 21 days of the invoice date. TDS to be deducted u/s 194J."], p: "Less: Advance recd. vide NEFT dt. 02-Nov-2026 | Rs. 1,00,000.00" }, [254000, ["INR", "Rs"], "2026-12-01"],
{ gross: { a: ["354000.00", "Gross Total | Rs. 3,54,000.00"], p: undefined }, net: { a: ["300000.00", "Stage III fees | Rs. 3,00,000.00"], p: undefined }, advDate: { i: ["2026-11-02", "Less: Advance recd. vide NEFT dt. 02-Nov-2026 | Rs. 1,00,000.00"] } });

C("ie1", `Corrib Software Ltd | Invoice 2026/310
VAT Reg No IE0000000A | Date | 02/12/2026
Customer | Claddagh Hotels DAC
Support contract Q1 2027 | €1,500.00
On-site day | €650.00
Total Net | €2,150.00
Total VAT @ 23% | €494.50
Total Payable | €2,644.50
Payment due no later than 16 January 2027
Contract runs 1 January 2027 to 31 March 2027
IBAN IE00 XXXX 0000 0000 0000 00`, { w: ["Corrib Software Ltd", "Claddagh Hotels DAC", "2026/310"], a: ["2644.50", "Total Payable | €2,644.50"], i: ["2026-12-02", "VAT Reg No IE0000000A | Date | 02/12/2026"], d: ["2027-01-16", "Payment due no later than 16 January 2027"] }, [2644.5, "EUR", "2027-01-16"],
{ net: { a: ["2150.00", "Total Net | €2,150.00"] }, contract: { d: ["2027-03-31", "Contract runs 1 January 2027 to 31 March 2027"] }, gbp: { c: "GBP" }, onlyIssuedAmbig: { d: ["2026-12-02", "VAT Reg No IE0000000A | Date | 02/12/2026"] } });

C("za1", `TAX INVOICE
Fynbos Fleet Services (Pty) Ltd
VAT No: 4000000000 | Invoice No: | IN100783
Customer: | Date: | 2026/11/19
Protea Logistics CC | Due Date: | 2026/12/19
Description | Excl. Price | VAT % | Excl. Total | Incl. Total
Service, truck CA 000-000 | R8 400.00 | 15.00% | R8 400.00 | R9 660.00
Tyres x 2 | R3 150.00 | 15.00% | R6 300.00 | R7 245.00
Total Exclusive: | R14 700.00
Total VAT: | R2 205.00
Total: | R16 905.00
BALANCE DUE | R16 905.00`, { w: ["Fynbos Fleet Services (Pty) Ltd", "Protea Logistics CC", "IN100783"], a: ["16905.00", "BALANCE DUE | R16 905.00"], i: ["2026-11-19", "Customer: | Date: | 2026/11/19"], d: ["2026-12-19", "Protea Logistics CC | Due Date: | 2026/12/19"] }, [16905, ["ZAR", "R"], "2026-12-19"],
{ excl: { a: ["14700.00", "Total Exclusive: | R14 700.00"] }, line: { a: ["9660.00", "Service, truck CA 000-000 | R8 400.00 | 15.00% | R8 400.00 | R9 660.00"] }, issued: { d: ["2026-11-19", "Customer: | Date: | 2026/11/19"] } });

C("za2 deposit terms", `Thandi Mokoena Events
Invoice TME-77 / 6 November 2026
For: Karoo Wine Festival NPC
Stage and lighting ................ R 24 500,00
Crew ................ R 9 800,00
TOTAL DUE ................ R 34 300,00
50% deposit (R 17 150,00) payable on acceptance, balance within 14 days of the event.
Event date: 28 November 2026
Not registered for VAT`, { w: ["Thandi Mokoena Events", "Karoo Wine Festival NPC", "TME-77"], a: ["34300.00", "TOTAL DUE ................ R 34 300,00"], i: ["2026-11-06", "Invoice TME-77 / 6 November 2026"] }, [34300, ["ZAR", "R"], "", "part"],
{ depPaid: { p: "50% deposit (R 17 150,00) payable on acceptance, balance within 14 days of the event." }, days: { n: ["14", "50% deposit (R 17 150,00) payable on acceptance, balance within 14 days of the event."] }, event: { d: ["2026-11-28", "Event date: 28 November 2026"] } });

C("uk7 account statement on invoice", `Pennine Water Coolers Ltd
INVOICE NUMBER 88412 | INVOICE DATE 01.12.26
CUSTOMER Lowfield Primary School
Rental, December | £36.00
Bottles x 10 | £55.00
Net | £91.00
VAT | £18.20
This invoice | £109.20
Previous balance | £218.40
Payments received since last invoice | -£218.40
Total to pay | £109.20
Collected by Direct Debit on or after 15.12.26`, { w: ["Pennine Water Coolers Ltd", "Lowfield Primary School", "88412"], a: ["109.20", "Total to pay | £109.20"], i: ["2026-12-01", "INVOICE NUMBER 88412 | INVOICE DATE 01.12.26"], d: ["2026-12-15", "Collected by Direct Debit on or after 15.12.26"] }, [109.2, "GBP", "2026-12-15"],
{ prevPaid: { p: "Payments received since last invoice | -£218.40" }, prev: { a: ["218.40", "Previous balance | £218.40"] }, net: { a: ["91.00", "Net | £91.00"] } });

// ---------- German
C("de1 sevdesk", `Holzwerk Brandt GmbH · Gewerbestr. 4 · 48155 Münster
Praxis Dr. Lindemann | Rechnungsnr. | RE-1204
Domplatz 9 | Kundennr. | 10077
48143 Münster | Rechnungsdatum | 17.11.2026
Lieferdatum | 12.11.2026
Rechnung Nr. RE-1204
Pos. | Beschreibung | Menge | Einzelpreis | Gesamtpreis
1. | Empfangstresen nach Maß | 1,00 Stk | 3.480,00 EUR | 3.480,00 EUR
2. | Montage | 6,00 Std | 58,00 EUR | 348,00 EUR
Gesamtbetrag netto | 3.828,00 EUR
zzgl. Umsatzsteuer 19% | 727,32 EUR
Gesamtbetrag brutto | 4.555,32 EUR
Bitte überweisen Sie den Rechnungsbetrag bis zum 01.12.2026.
Bei Zahlung bis 24.11.2026 gewähren wir 2 % Skonto (4.464,21 EUR).`, { w: ["Holzwerk Brandt GmbH", "Praxis Dr. Lindemann", "RE-1204"], a: ["4555.32", "Gesamtbetrag brutto | 4.555,32 EUR"], i: ["2026-11-17", "48143 Münster | Rechnungsdatum | 17.11.2026"], d: ["2026-12-01", "Bitte überweisen Sie den Rechnungsbetrag bis zum 01.12.2026."] }, [4555.32, "EUR", "2026-12-01"],
{ netto: { a: ["3828.00", "Gesamtbetrag netto | 3.828,00 EUR"] }, skonto: { d: ["2026-11-24", "Bei Zahlung bis 24.11.2026 gewähren wir 2 % Skonto (4.464,21 EUR)."] }, skontoAmt: { a: ["4464.21", "Bei Zahlung bis 24.11.2026 gewähren wir 2 % Skonto (4.464,21 EUR)."] }, skontoPaid: { p: "Bei Zahlung bis 24.11.2026 gewähren wir 2 % Skonto (4.464,21 EUR)." } });

C("de2 kleinunternehmer", `Mira Falkenstein
Illustration
An
Verlag Sonnenuhr
Rechnung 23/2026
Datum: 5. Dezember 2026
Leistungszeitraum: November 2026
Umschlagillustration
750,00 €
Nutzungsrecht, 2 Jahre
250,00 €
Rechnungsbetrag
1.000,00 €
Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.
Zahlbar innerhalb von 14 Tagen ohne Abzug.`, { w: ["Mira Falkenstein", "Verlag Sonnenuhr", "23/2026"], a: ["1000.00", "1.000,00 €"], i: ["2026-12-05", "Datum: 5. Dezember 2026"], n: ["14", "Zahlbar innerhalb von 14 Tagen ohne Abzug."] }, [1000, "EUR", "2026-12-19"],
{ line: { a: ["750.00", "750,00 €"] }, para19: { n: ["19", "Gemäß § 19 UStG wird keine Umsatzsteuer berechnet."] }, terms: { p: "Zahlbar innerhalb von 14 Tagen ohne Abzug." } });

C("de3 abschlag", `Elektro Kuhn e.K. | Schlussrechnung
Rechnungs-Nr. 2026-0588 | Datum 09.11.2026
Bauherr: Baugruppe Lindenhof GbR
Gesamtleistung netto | 12.000,00
19 % MwSt. | 2.280,00
Gesamtleistung brutto | 14.280,00
abzgl. 1. Abschlagszahlung vom 03.09.2026 | - 5.950,00
abzgl. 2. Abschlagszahlung vom 07.10.2026 | - 4.760,00
Noch zu zahlen | 3.570,00 €
Zahlungsziel: 30 Tage`, { w: ["Elektro Kuhn e.K.", "Baugruppe Lindenhof GbR", "2026-0588"], a: ["3570.00", "Noch zu zahlen | 3.570,00 €"], i: ["2026-11-09", "Rechnungs-Nr. 2026-0588 | Datum 09.11.2026"], n: ["30", "Zahlungsziel: 30 Tage"], p: "abzgl. 1. Abschlagszahlung vom 03.09.2026 | - 5.950,00" }, [3570, "EUR", "2026-12-09"],
{ brutto: { a: ["14280.00", "Gesamtleistung brutto | 14.280,00"], p: undefined }, netto: { a: ["12000.00", "Gesamtleistung netto | 12.000,00"], p: undefined }, abschlagDatum: { i: ["2026-09-03", "abzgl. 1. Abschlagszahlung vom 03.09.2026 | - 5.950,00"] } });

C("de4 bar bezahlt", `Fahrradwerkstatt Speiche
Rechnung Nr. 4471 vom 20.10.2026
Kunde: Kurierkollektiv Nord eG
Inspektion Lastenrad | 89,00 €
Bremsbeläge | 34,00 €
Summe | 123,00 €
darin enthalten 19 % MwSt. | 19,64 €
Betrag am 20.10.2026 in bar dankend erhalten.`, { w: ["Fahrradwerkstatt Speiche", "Kurierkollektiv Nord eG", "4471"], a: ["123.00", "Summe | 123,00 €"], i: ["2026-10-20", "Rechnung Nr. 4471 vom 20.10.2026"], p: "Betrag am 20.10.2026 in bar dankend erhalten." }, [123, "EUR", "", "paid"],
{ leftOut: { p: undefined }, leftOutDays: { p: undefined, n: ["0", "Betrag am 20.10.2026 in bar dankend erhalten."] } });

C("ch1 swiss", `Bergquell Informatik AG
Rechnung 90215
Rechnungsdatum: 23.11.2026 | Zahlbar bis: 23.12.2026
Seewind Yachtschule, 8810 Horgen
Wartung Server | CHF 1'150.00
Lizenzen | CHF 420.00
Zwischentotal | CHF 1'570.00
MWST 8.1% | CHF 127.17
Rundungsdifferenz | CHF -0.02
Total | CHF 1'697.15
Empfangsschein | Zahlteil
Währung | Betrag | Währung | Betrag
CHF | 1 697.15 | CHF | 1 697.15`, { w: ["Bergquell Informatik AG", "Seewind Yachtschule", "90215"], a: ["1697.15", "Total | CHF 1'697.15"], i: ["2026-11-23", "Rechnungsdatum: 23.11.2026 | Zahlbar bis: 23.12.2026"], d: ["2026-12-23", "Rechnungsdatum: 23.11.2026 | Zahlbar bis: 23.12.2026"] }, [1697.15, "CHF", "2026-12-23"],
{ sub: { a: ["1570.00", "Zwischentotal | CHF 1'570.00"] }, eur: { c: "EUR" }, dueIssued: { d: ["2026-11-23", "Rechnungsdatum: 23.11.2026 | Zahlbar bis: 23.12.2026"] } });

// ---------- French
C("fr1 acompte", `SARL Atelier du Canal | FACTURE N° F2026-0147
14 quai de Valmy, 75010 Paris | Date : 13/11/2026
Client : Librairie des Tilleuls
Échéance : 13/12/2026
Désignation | Qté | PU HT | Total HT
Rayonnages sur mesure | 1 | 2 600,00 € | 2 600,00 €
Pose | 8 | 48,00 € | 384,00 €
Total HT | 2 984,00 €
TVA 20 % | 596,80 €
Total TTC | 3 580,80 €
Acompte versé le 15/10/2026 | 1 000,00 €
Net à payer | 2 580,80 €
En cas de retard, pénalités de 3 fois le taux légal et indemnité forfaitaire de 40 €.`, { w: ["SARL Atelier du Canal", "Librairie des Tilleuls", "F2026-0147"], a: ["2580.80", "Net à payer | 2 580,80 €"], i: ["2026-11-13", "14 quai de Valmy, 75010 Paris | Date : 13/11/2026"], d: ["2026-12-13", "Échéance : 13/12/2026"], p: "Acompte versé le 15/10/2026 | 1 000,00 €" }, [2580.8, "EUR", "2026-12-13"],
{ ttc: { a: ["3580.80", "Total TTC | 3 580,80 €"], p: undefined }, ht: { a: ["2984.00", "Total HT | 2 984,00 €"], p: undefined }, acompteDue: { d: ["2026-10-15", "Acompte versé le 15/10/2026 | 1 000,00 €"] } });

C("fr2 micro", `Camille Roussel - Traductrice
Facture n° 2026-32 du 30 novembre 2026
Destinataire
Éditions du Phare
Traduction, 12 400 mots à 0,11 €
1 364,00 €
Relecture
180,00 €
Montant total à régler
1 544,00 €
TVA non applicable, art. 293 B du CGI
Règlement à 30 jours date de facture, par virement
Aucun escompte pour paiement anticipé`, { w: ["Camille Roussel", "Éditions du Phare", "2026-32"], a: ["1544.00", "1 544,00 €"], i: ["2026-11-30", "Facture n° 2026-32 du 30 novembre 2026"], n: ["30", "Règlement à 30 jours date de facture, par virement"] }, [1544, "EUR", "2026-12-30"],
{ line: { a: ["1364.00", "1 364,00 €"] }, reglement: { p: "Règlement à 30 jours date de facture, par virement" } });

C("fr3 fin de mois", `TRANSPORTS MERCADIER
Facture FA004512
Date de facture | Client | Mode de règlement
06/11/2026 | 411GARO | Virement 45 jours fin de mois
Facturé à : Vignobles Garonne SAS
Livraisons octobre | 1 890,00
Surcharge carburant | 94,50
Montant HT | 1 984,50
Montant TVA | 396,90
Montant TTC | 2 381,40
Net à payer en EUR | 2 381,40
Date d'échéance | 31/12/2026`, { w: ["TRANSPORTS MERCADIER", "Vignobles Garonne SAS", "FA004512"], a: ["2381.40", "Net à payer en EUR | 2 381,40"], i: ["2026-11-06", "06/11/2026 | 411GARO | Virement 45 jours fin de mois"], d: ["2026-12-31", "Date d'échéance | 31/12/2026"] }, [2381.4, "EUR", "2026-12-31"],
{ days45: { d: undefined, n: ["45", "06/11/2026 | 411GARO | Virement 45 jours fin de mois"] }, ht: { a: ["1984.50", "Montant HT | 1 984,50"] }, tva: { a: ["396.90", "Montant TVA | 396,90"] } });

C("fr4 acquittée", `Garage Pelletier & Fils
FACTURE 8820 - 03/11/2026
M. le Directeur, Ambulances du Val
Vidange et filtres | 142,00
Main d'oeuvre | 96,00
Total HT | 238,00 €
TVA 20% | 47,60 €
Total TTC | 285,60 €
Facture acquittée le 03/11/2026 par carte bancaire`, { w: ["Garage Pelletier & Fils", "Ambulances du Val", "8820"], a: ["285.60", "Total TTC | 285,60 €"], i: ["2026-11-03", "FACTURE 8820 - 03/11/2026"], p: "Facture acquittée le 03/11/2026 par carte bancaire" }, [285.6, "EUR", "", "paid"],
{ leftOut: { p: undefined }, dueToday: { p: undefined, d: ["2026-11-03", "Facture acquittée le 03/11/2026 par carte bancaire"] } });

C("qc1", `Studio Boréal inc. | FACTURE
Facturé à : Fromagerie du Fjord | No 1067
Date de facturation : 2026-11-27
Date d'échéance : 2026-12-27
Refonte du site | 2 000,00 $
Sous-total | 2 000,00 $
TPS 5 % | 100,00 $
TVQ 9,975 % | 199,50 $
Total (CAD) | 2 299,50 $
Montant payé | 0,00 $
Solde dû | 2 299,50 $`, { w: ["Studio Boréal inc.", "Fromagerie du Fjord", "1067"], a: ["2299.50", "Solde dû | 2 299,50 $"], i: ["2026-11-27", "Date de facturation : 2026-11-27"], d: ["2026-12-27", "Date d'échéance : 2026-12-27"] }, [2299.5, "CAD", "2026-12-27"],
{ sub: { a: ["2000.00", "Sous-total | 2 000,00 $"] }, zero: { p: "Montant payé | 0,00 $" }, usd: { c: "USD" } });

// ---------- Spanish
C("es1 irpf", `Lucía Ferrer Montes | NIF 00000000T
Factura nº 2026/058 | Fecha: 25/11/2026
Cliente: Bodegas Alcaraz S.L.
Diseño de etiqueta | 1.200,00 €
Sesión de fotos | 400,00 €
Base imponible | 1.600,00 €
IVA 21% | 336,00 €
Retención IRPF 15% | -240,00 €
Total factura | 1.696,00 €
Vencimiento: 25/12/2026
Forma de pago: transferencia`, { w: ["Lucía Ferrer Montes", "Bodegas Alcaraz S.L.", "2026/058"], a: ["1696.00", "Total factura | 1.696,00 €"], i: ["2026-11-25", "Factura nº 2026/058 | Fecha: 25/11/2026"], d: ["2026-12-25", "Vencimiento: 25/12/2026"] }, [1696, "EUR", "2026-12-25"],
{ base: { a: ["1600.00", "Base imponible | 1.600,00 €"] }, irpfPaid: { p: "Retención IRPF 15% | -240,00 €" }, iva: { a: ["336.00", "IVA 21% | 336,00 €"] } });

C("es2 anticipo", `REFORMAS OLIVARES
FACTURA
Número: R-0215
Fecha de emisión: 16 de noviembre de 2026
Cliente: Clínica Dental Miramar
Importe obra | 6.500,00
IVA (21 %) | 1.365,00
Importe total | 7.865,00
Entregado a cuenta el 2 de octubre de 2026 | 2.500,00
Pendiente de pago | 5.365,00 €
Pago a 15 días desde la fecha de factura`, { w: ["REFORMAS OLIVARES", "Clínica Dental Miramar", "R-0215"], a: ["5365.00", "Pendiente de pago | 5.365,00 €"], i: ["2026-11-16", "Fecha de emisión: 16 de noviembre de 2026"], n: ["15", "Pago a 15 días desde la fecha de factura"], p: "Entregado a cuenta el 2 de octubre de 2026 | 2.500,00" }, [5365, "EUR", "2026-12-01"],
{ total: { a: ["7865.00", "Importe total | 7.865,00"], p: undefined }, obra: { a: ["6500.00", "Importe obra | 6.500,00"], p: undefined }, pago: { p: "Pago a 15 días desde la fecha de factura" } });

C("mx1", `Taller Nopal Creativo SA de CV
Factura A-731
Fecha: 01/dic/2026
Receptor: Hotel Cenote Azul
Subtotal | $18,000.00
IVA 16% | $2,880.00
Total | $20,880.00 MXN
(Veinte mil ochocientos ochenta pesos 00/100 M.N.)
Condiciones de pago: contado
Pagado el 04/dic/2026 por SPEI`, { w: ["Taller Nopal Creativo SA de CV", "Hotel Cenote Azul", "A-731"], a: ["20880.00", "Total | $20,880.00 MXN"], i: ["2026-12-01", "Fecha: 01/dic/2026"], n: ["0", "Condiciones de pago: contado"], p: "Pagado el 04/dic/2026 por SPEI" }, [20880, "MXN", "2026-12-01", "paid"],
{ leftOut: { p: undefined }, leftOutUsd: { p: undefined, c: "USD" } });

// ---------- Italian
C("it1 ritenuta", `Studio Tecnico Ing. Paolo Verri
Fattura n. 41/2026 del 12/11/2026
Spett.le Cantiere Navale Tirreno S.r.l.
Onorario direzione lavori | € 3.000,00
Contributo Inarcassa 4% | € 120,00
Imponibile | € 3.120,00
IVA 22% | € 686,40
Totale fattura | € 3.806,40
Ritenuta d'acconto 20% su € 3.000,00 | - € 600,00
Netto a pagare | € 3.206,40
Pagamento: bonifico bancario entro il 12/12/2026`, { w: ["Studio Tecnico Ing. Paolo Verri", "Cantiere Navale Tirreno S.r.l.", "41/2026"], a: ["3206.40", "Netto a pagare | € 3.206,40"], i: ["2026-11-12", "Fattura n. 41/2026 del 12/11/2026"], d: ["2026-12-12", "Pagamento: bonifico bancario entro il 12/12/2026"] }, [3206.4, "EUR", "2026-12-12"],
{ totale: { a: ["3806.40", "Totale fattura | € 3.806,40"] }, ritPaid: { p: "Ritenuta d'acconto 20% su € 3.000,00 | - € 600,00" }, impon: { a: ["3120.00", "Imponibile | € 3.120,00"] } });

C("it2 saldato", `Pasticceria Fiordaliso snc | Fattura
Numero | 287 | Data | 24/10/2026
Cliente | Teatro San Biagio
Rinfresco 60 persone | 780,00
Totale imponibile | 780,00
IVA 10% | 78,00
Totale documento | € 858,00
Scadenze | 24/11/2026 | € 858,00
Saldato con bonifico del 18/11/2026`, { w: ["Pasticceria Fiordaliso snc", "Teatro San Biagio", "287"], a: ["858.00", "Totale documento | € 858,00"], i: ["2026-10-24", "Numero | 287 | Data | 24/10/2026"], d: ["2026-11-24", "Scadenze | 24/11/2026 | € 858,00"], p: "Saldato con bonifico del 18/11/2026" }, [858, "EUR", "2026-11-24", "paid"],
{ leftOut: { p: undefined }, wrongDate: { p: undefined, d: ["2026-11-18", "Saldato con bonifico del 18/11/2026"] } });

// ---------- Dutch
C("nl1 moneybird", `Factuur | Studio Waterlijn
Factuurnummer | 2026-0093 | Prinsengracht 1
Factuurdatum | 19-11-2026 | 1015 DV Amsterdam
Vervaldatum | 19-12-2026 | KVK 00000000
Aan: Stichting Buurthuis De Haven
Omschrijving | Bedrag | Btw
Huisstijl en logo | € 1.750,00 | 21%
Drukwerkbegeleiding | € 225,00 | 21%
Subtotaal | € 1.975,00
21% btw | € 414,75
Totaal | € 2.389,75
We verzoeken je vriendelijk het bovenstaande bedrag van € 2.389,75 voor 19-12-2026 te voldoen op onze bankrekening.`, { w: ["Studio Waterlijn", "Stichting Buurthuis De Haven", "2026-0093"], a: ["2389.75", "Totaal | € 2.389,75"], i: ["2026-11-19", "Factuurdatum | 19-11-2026 | 1015 DV Amsterdam"], d: ["2026-12-19", "Vervaldatum | 19-12-2026 | KVK 00000000"] }, [2389.75, "EUR", "2026-12-19"],
{ sub: { a: ["1975.00", "Subtotaal | € 1.975,00"] }, voldoen: { p: "We verzoeken je vriendelijk het bovenstaande bedrag van € 2.389,75 voor 19-12-2026 te voldoen op onze bankrekening." }, dueIssued: { d: ["2026-11-19", "Factuurdatum | 19-11-2026 | 1015 DV Amsterdam"] } });

C("nl2 ideal", `Bloemenatelier Margriet
FACTUUR 5561
Datum: 7 november 2026
Klant: Uitgeverij Kompas BV
Boeketten receptie | 6 | 27,50 | 165,00
Bezorging | 1 | 12,50 | 12,50
Totaal incl. btw | € 177,50
Waarvan btw 9% | € 14,66
Reeds voldaan via iDEAL op 7 november 2026`, { w: ["Bloemenatelier Margriet", "Uitgeverij Kompas BV", "5561"], a: ["177.50", "Totaal incl. btw | € 177,50"], i: ["2026-11-07", "Datum: 7 november 2026"], p: "Reeds voldaan via iDEAL op 7 november 2026" }, [177.5, "EUR", "", "paid"],
{ leftOut: { p: undefined }, dueOn: { p: undefined, d: ["2026-11-07", "Reeds voldaan via iDEAL op 7 november 2026"] } });

C("nl3 aanbetaling", `Timmerbedrijf Van Rooijen
Factuurnr: TR-2210 | Datum: 26-11-2026
Opdrachtgever: VvE Zonnehof
Dakkapel plaatsen | € 8.400,00
Btw 21% | € 1.764,00
Totaal | € 10.164,00
Aanbetaling ontvangen 28-10-2026 | € 4.000,00
Te betalen | € 6.164,00
Betalingstermijn 14 dagen`, { w: ["Timmerbedrijf Van Rooijen", "VvE Zonnehof", "TR-2210"], a: ["6164.00", "Te betalen | € 6.164,00"], i: ["2026-11-26", "Factuurnr: TR-2210 | Datum: 26-11-2026"], n: ["14", "Betalingstermijn 14 dagen"], p: "Aanbetaling ontvangen 28-10-2026 | € 4.000,00" }, [6164, "EUR", "2026-12-10"],
{ totaal: { a: ["10164.00", "Totaal | € 10.164,00"], p: undefined }, excl: { a: ["8400.00", "Dakkapel plaatsen | € 8.400,00"], p: undefined }, aanb: { a: ["4000.00", "Aanbetaling ontvangen 28-10-2026 | € 4.000,00"], p: undefined } });

// ---------- Portuguese
C("pt1", `Oficina do Livro, Lda | Fatura FT 2026/412
Exmo.(s) Sr.(s) | Escola Secundária do Mondego
Data de emissão | 20/11/2026
Data de vencimento | 20/12/2026
Encadernação de 30 volumes | 540,00 €
Restauro | 160,00 €
Total ilíquido | 700,00 €
IVA 23% | 161,00 €
Total a pagar | 861,00 €
Processado por programa certificado n.º 0000/AT`, { w: ["Oficina do Livro, Lda", "Escola Secundária do Mondego", "FT 2026/412"], a: ["861.00", "Total a pagar | 861,00 €"], i: ["2026-11-20", "Data de emissão | 20/11/2026"], d: ["2026-12-20", "Data de vencimento | 20/12/2026"] }, [861, "EUR", "2026-12-20"],
{ iliq: { a: ["700.00", "Total ilíquido | 700,00 €"] }, iva: { a: ["161.00", "IVA 23% | 161,00 €"] }, issued: { d: ["2026-11-20", "Data de emissão | 20/11/2026"] } });

C("br1", `Ipê Produções Audiovisuais Ltda
FATURA Nº 0098
Emissão: 18/11/2026 | Vencimento: 28/11/2026
Cliente: Cervejaria Mata Atlântica
Vídeo institucional | R$ 7.500,00
Desconto | R$ 500,00
Valor total | R$ 7.000,00
Sinal recebido em 05/11/2026 | R$ 3.500,00
Saldo a pagar | R$ 3.500,00
Multa de 2% após o vencimento`, { w: ["Ipê Produções Audiovisuais Ltda", "Cervejaria Mata Atlântica", "0098"], a: ["3500.00", "Saldo a pagar | R$ 3.500,00"], i: ["2026-11-18", "Emissão: 18/11/2026 | Vencimento: 28/11/2026"], d: ["2026-11-28", "Emissão: 18/11/2026 | Vencimento: 28/11/2026"], p: "Sinal recebido em 05/11/2026 | R$ 3.500,00" }, [3500, "BRL", "2026-11-28"],
{ total: { a: ["7000.00", "Valor total | R$ 7.000,00"], p: undefined }, bruto: { a: ["7500.00", "Vídeo institucional | R$ 7.500,00"], p: undefined }, dueIssued: { d: ["2026-11-18", "Emissão: 18/11/2026 | Vencimento: 28/11/2026"] } });

// ---------- Swedish, Danish
C("se1 fortnox", `Faktura
Norrsken Bygg AB | Fakturanr | 1583
Fakturadatum | 2026-11-23
Kund | Betalningsvillkor | 30 dagar
Brf Tallbacken | Förfallodatum | 2026-12-23
Dröjsmålsränta | 8,00 %
Benämning | Antal | À-pris | Summa
Fönsterbyte | 4 | 3 200,00 | 12 800,00
Exkl. moms | Moms % | Moms kr | Öresutj. | Totalt
12 800,00 | 25 | 3 200,00 | 0,00 | 16 000,00
ATT BETALA | SEK 16 000,00
Bankgiro 000-0000 | Godkänd för F-skatt`, { w: ["Norrsken Bygg AB", "Brf Tallbacken", "1583"], a: ["16000.00", "ATT BETALA | SEK 16 000,00"], i: ["2026-11-23", "Fakturadatum | 2026-11-23"], d: ["2026-12-23", "Brf Tallbacken | Förfallodatum | 2026-12-23"], n: ["30", "Kund | Betalningsvillkor | 30 dagar"] }, [16000, "SEK", "2026-12-23"],
{ exkl: { a: ["12800.00", "12 800,00 | 25 | 3 200,00 | 0,00 | 16 000,00"] }, issued: { d: ["2026-11-23", "Fakturadatum | 2026-11-23"], n: undefined }, dkk: { c: "DKK" } });

C("se2 swish", `Elin Sandberg Foto
Faktura 26-14, 2 november 2026
Till: Skärgårdens Bryggeri
Produktbilder | 4 500 kr
Moms 25% | 1 125 kr
Summa inkl. moms | 5 625 kr
Betalas senast 2 december 2026
Betald via Swish 9 november 2026`, { w: ["Elin Sandberg Foto", "Skärgårdens Bryggeri", "26-14"], a: ["5625", "Summa inkl. moms | 5 625 kr"], i: ["2026-11-02", "Faktura 26-14, 2 november 2026"], d: ["2026-12-02", "Betalas senast 2 december 2026"], p: "Betald via Swish 9 november 2026" }, [5625, ["SEK", "kr"], "2026-12-02", "paid"],
{ leftOut: { p: undefined } });

C("dk1", `Vesterbro Webbureau ApS
FAKTURA
Fakturanr. | 20418
Dato | 24-11-2026
Havnens Fiskehus | CVR-nr. 00000000
Beskrivelse | Antal | Enhedspris | Pris
Webshop, opsætning | 20,00 | 850,00 | 17.000,00
Subtotal | 17.000,00
Moms (25,00%) | 4.250,00
Total DKK | 21.250,00
Betalingsbetingelser: Netto 14 dage - Forfaldsdato: 08-12-2026
Beløbet indbetales på bankkonto
Ved betaling efter forfald tilskrives der renter på 0,81%`, { w: ["Vesterbro Webbureau ApS", "Havnens Fiskehus", "20418"], a: ["21250.00", "Total DKK | 21.250,00"], i: ["2026-11-24", "Dato | 24-11-2026"], d: ["2026-12-08", "Betalingsbetingelser: Netto 14 dage - Forfaldsdato: 08-12-2026"], n: ["14", "Betalingsbetingelser: Netto 14 dage - Forfaldsdato: 08-12-2026"] }, [21250, "DKK", "2026-12-08"],
{ sub: { a: ["17000.00", "Subtotal | 17.000,00"] }, renter: { p: "Ved betaling efter forfald tilskrives der renter på 0,81%" }, sek: { c: "SEK" }, moms: { a: ["4250.00", "Moms (25,00%) | 4.250,00"] } });

C("dk2 mobilepay", `Keramik ved Karen Holm
Faktura nr. 309 | 5. november 2026
Kunde: Café Solsikken
40 kopper á 95 kr. | 3.800,00 kr.
Fragt | 150,00 kr.
I alt inkl. moms | 3.950,00 kr.
Heraf moms | 790,00 kr.
Betalingsfrist: 8 dage
Modtaget á conto 1.500,00 kr. den 20. oktober 2026
Restbeløb | 2.450,00 kr.`, { w: ["Keramik ved Karen Holm", "Café Solsikken", "309"], a: ["2450.00", "Restbeløb | 2.450,00 kr."], i: ["2026-11-05", "Faktura nr. 309 | 5. november 2026"], n: ["8", "Betalingsfrist: 8 dage"], p: "Modtaget á conto 1.500,00 kr. den 20. oktober 2026" }, [2450, ["DKK", "kr"], "2026-11-13"],
{ ialt: { a: ["3950.00", "I alt inkl. moms | 3.950,00 kr."], p: undefined }, varer: { a: ["3800.00", "40 kopper á 95 kr. | 3.800,00 kr."], p: undefined }, moms: { a: ["790.00", "Heraf moms | 790,00 kr."], p: undefined } });
