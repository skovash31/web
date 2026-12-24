// ===== ELEMENT DATA: symbol,name,mass,melt K,boil K,density g/cm3,electronegativity,category =====
const ELRAW=`H,Hydrogen,1.008,14.01,20.28,.071,2.2,n|He,Helium,4.003,.95,4.22,.125,0,g|Li,Lithium,6.94,453.7,1615,.534,.98,a|Be,Beryllium,9.012,1560,2742,1.85,1.57,e|B,Boron,10.81,2349,4200,2.34,2.04,m|C,Carbon,12.011,3915,3915,2.26,2.55,n|N,Nitrogen,14.007,63.2,77.4,.808,3.04,n|O,Oxygen,15.999,54.4,90.2,1.141,3.44,n|F,Fluorine,18.998,53.5,85,1.5,3.98,h|Ne,Neon,20.18,24.6,27.1,1.207,0,g|Na,Sodium,22.99,370.9,1156,.968,.93,a|Mg,Magnesium,24.305,923,1363,1.738,1.31,e|Al,Aluminium,26.982,933.5,2743,2.7,1.61,p|Si,Silicon,28.085,1687,3538,2.33,1.9,m|P,Phosphorus,30.974,317.3,553.7,1.82,2.19,n|S,Sulfur,32.06,388.4,717.8,2.07,2.58,n|Cl,Chlorine,35.45,171.6,239.1,1.56,3.16,h|Ar,Argon,39.95,83.8,87.3,1.4,0,g|K,Potassium,39.098,336.7,1032,.862,.82,a|Ca,Calcium,40.078,1115,1757,1.55,1,e|Sc,Scandium,44.956,1814,3109,2.99,1.36,t|Ti,Titanium,47.867,1941,3560,4.5,1.54,t|V,Vanadium,50.942,2183,3680,6.11,1.63,t|Cr,Chromium,51.996,2180,2944,7.15,1.66,t|Mn,Manganese,54.938,1519,2334,7.3,1.55,t|Fe,Iron,55.845,1811,3134,7.87,1.83,t|Co,Cobalt,58.933,1768,3200,8.86,1.88,t|Ni,Nickel,58.693,1728,3186,8.9,1.91,t|Cu,Copper,63.546,1357.8,2835,8.96,1.9,t|Zn,Zinc,65.38,692.7,1180,7.13,1.65,t|Ga,Gallium,69.723,302.9,2673,5.91,1.81,p|Ge,Germanium,72.63,1211.4,3106,5.32,2.01,m|As,Arsenic,74.922,887,887,5.73,2.18,m|Se,Selenium,78.971,494,958,4.81,2.55,n|Br,Bromine,79.904,265.8,332,3.1,2.96,h|Kr,Krypton,83.798,115.8,119.9,2.41,0,g|Rb,Rubidium,85.468,312.5,961,1.53,.82,a|Sr,Strontium,87.62,1050,1650,2.64,.95,e|Y,Yttrium,88.906,1799,3203,4.47,1.22,t|Zr,Zirconium,91.224,2128,4650,6.52,1.33,t|Nb,Niobium,92.906,2750,5017,8.57,1.6,t|Mo,Molybdenum,95.95,2896,4912,10.2,2.16,t|Tc,Technetium,98,2430,4538,11,1.9,t|Ru,Ruthenium,101.07,2607,4423,12.1,2.2,t|Rh,Rhodium,102.91,2237,3968,12.4,2.28,t|Pd,Palladium,106.42,1828,3236,12,2.2,t|Ag,Silver,107.87,1234.9,2435,10.5,1.93,t|Cd,Cadmium,112.41,594.2,1040,8.69,1.69,t|In,Indium,114.82,429.7,2345,7.31,1.78,p|Sn,Tin,118.71,505.1,2875,7.29,1.96,p|Sb,Antimony,121.76,903.8,1908,6.68,2.05,m|Te,Tellurium,127.6,722.7,1261,6.23,2.1,m|I,Iodine,126.9,386.9,457.4,4.93,2.66,h|Xe,Xenon,131.29,161.4,165.1,2.94,0,g|Cs,Caesium,132.91,301.6,944,1.87,.79,a|Ba,Barium,137.33,1000,2118,3.62,.89,e|La,Lanthanum,138.91,1193,3737,6.15,1.1,l|Ce,Cerium,140.12,1068,3716,6.77,1.12,l|Pr,Praseodymium,140.91,1208,3403,6.77,1.13,l|Nd,Neodymium,144.24,1297,3347,7.01,1.14,l|Pm,Promethium,145,1315,3273,7.26,1.13,l|Sm,Samarium,150.36,1345,2173,7.52,1.17,l|Eu,Europium,151.96,1099,1802,5.24,1.2,l|Gd,Gadolinium,157.25,1585,3273,7.9,1.2,l|Tb,Terbium,158.93,1629,3396,8.23,1.2,l|Dy,Dysprosium,162.5,1680,2840,8.54,1.22,l|Ho,Holmium,164.93,1734,2873,8.79,1.23,l|Er,Erbium,167.26,1802,3141,9.07,1.24,l|Tm,Thulium,168.93,1818,2223,9.32,1.25,l|Yb,Ytterbium,173.05,1097,1469,6.9,1.1,l|Lu,Lutetium,174.97,1925,3675,9.84,1.27,l|Hf,Hafnium,178.49,2506,4876,13.3,1.3,t|Ta,Tantalum,180.95,3290,5731,16.4,1.5,t|W,Tungsten,183.84,3695,6203,19.3,2.36,t|Re,Rhenium,186.21,3459,5869,20.8,1.9,t|Os,Osmium,190.23,3306,5285,22.59,2.2,t|Ir,Iridium,192.22,2719,4403,22.56,2.2,t|Pt,Platinum,195.08,2041.4,4098,21.45,2.28,t|Au,Gold,196.97,1337.3,3243,19.3,2.54,t|Hg,Mercury,200.59,234.3,629.9,13.53,2,t|Tl,Thallium,204.38,577,1746,11.8,1.62,p|Pb,Lead,207.2,600.6,2022,11.34,2.33,p|Bi,Bismuth,208.98,544.7,1837,9.78,2.02,p|Po,Polonium,209,527,1235,9.2,2,p|At,Astatine,210,575,610,6.35,2.2,h|Rn,Radon,222,202,211.5,4.4,0,g|Fr,Francium,223,300,950,2.48,.79,a|Ra,Radium,226,973,2010,5.5,.9,e|Ac,Actinium,227,1500,3500,10,1.1,c|Th,Thorium,232.04,2023,5061,11.7,1.3,c|Pa,Protactinium,231.04,1841,4300,15.4,1.5,c|U,Uranium,238.03,1405.3,4404,19.1,1.38,c|Np,Neptunium,237,912,4447,20.2,1.36,c|Pu,Plutonium,244,912.5,3505,19.8,1.28,c|Am,Americium,243,1449,2880,12,1.13,c|Cm,Curium,247,1613,3383,13.5,1.28,c|Bk,Berkelium,247,1259,2900,14.8,1.3,c|Cf,Californium,251,1173,1743,15.1,1.3,c|Es,Einsteinium,252,1133,1269,8.84,1.3,c|Fm,Fermium,257,1800,3000,9.7,1.3,c|Md,Mendelevium,258,1100,3000,10.3,1.3,c|No,Nobelium,259,1100,3000,9.9,1.3,c|Lr,Lawrencium,262,1900,3500,14.4,1.3,c|Rf,Rutherfordium,267,2400,5800,17,0,u|Db,Dubnium,268,3000,6000,21.6,0,u|Sg,Seaborgium,269,3000,6000,23,0,u|Bh,Bohrium,270,3000,6000,26,0,u|Hs,Hassium,269,3000,6000,28,0,u|Mt,Meitnerium,278,3000,6000,27,0,u|Ds,Darmstadtium,281,3000,6000,26,0,u|Rg,Roentgenium,282,3000,6000,23,0,u|Cn,Copernicium,285,283,340,14,0,u|Nh,Nihonium,286,700,1400,16,0,u|Fl,Flerovium,289,284,380,11.4,0,u|Mc,Moscovium,290,700,1400,13.5,0,u|Lv,Livermorium,293,700,1100,12.9,0,u|Ts,Tennessine,294,700,883,7.2,0,u|Og,Oganesson,294,325,450,7,0,u`;
const CATN={n:'Nonmetal',g:'Noble gas',a:'Alkali metal',e:'Alkaline earth',m:'Metalloid',h:'Halogen',t:'Transition metal',p:'Post-transition metal',l:'Lanthanide',c:'Actinide',u:'Superheavy'};
const ELCOL={C:'#34363a',S:'#e6d23c',P:'#e8e0c4',Cl:'#b9d44a',Br:'#8e2a14',I:'#4b2d63',F:'#e6e6a0',O:'#b9d6ee',N:'#b7bfd2',H:'#dfe6ee',Cu:'#c8723f',Au:'#e3b43a',Cs:'#d3bd74',B:'#5a4a42',Si:'#6d7480',Se:'#7d4a44',Os:'#93a3b8',Co:'#a3a6b4',Ag:'#dadde0',Al:'#c9ced3',Hg:'#c3c8ce',Pb:'#6c7078',Bi:'#c2aeb0',As:'#77787a',Te:'#a8a59b',Ti:'#9a9a9c',W:'#85878a',Fe:'#8d8f94',Zn:'#a9b0b8',Mg:'#c5c8c6',He:'#f0d9c8',Ne:'#f0b8a0',Ar:'#c9b6e6',Kr:'#d8dcec',Xe:'#b6c9f0',Rn:'#bfe6c0',U:'#7c8270',Ca:'#c4bfae',Na:'#cfd0cc',K:'#c3c4cb',Li:'#c9c9c4'};
// Compounds: key|name|mp|bp|density|color|Hf kJ/mol|flags(s=soluble) |formula if different
const CPRAW=`H2O|Water|273.15|373.15|1|#3f86c9|-285.8|
H2O2|Hydrogen peroxide|272.7|423|1.45|#a8cfe8|-187.8|s
O3|Ozone|80.7|161.2|1.35|#7fa8e8|142.7|
CO|Carbon monoxide|68|81.6|.79|#c8c8cc|-110.5|
CO2|Carbon dioxide|194.7|194.7|1.56|#d5dade|-393.5|
NO|Nitric oxide|109.5|121.4|1.27|#cfd6e0|91.3|
NO2|Nitrogen dioxide|262|294|1.88|#a8461c|33.2|
SO2|Sulfur dioxide|200|263|1.46|#dcdcc8|-296.8|
SO3|Sulfur trioxide|290|318|1.92|#e8e8e8|-441|
NH3|Ammonia|195.4|239.8|.73|#cfe0e8|-45.9|s
HF|Hydrogen fluoride|189.6|292.7|1.15|#dfe8d8|-273.3|s
HCl|Hydrogen chloride|159|188|1.49|#dfe8cf|-92.3|s
HBr|Hydrogen bromide|186|207|2.6|#e8d8c8|-36.3|s
HI|Hydrogen iodide|222|237.6|2.85|#ddcfe4|26.5|s
H2S|Hydrogen sulfide|187.7|212.9|1.36|#e4e2b8|-20.6|
HNO3|Nitric acid|231|356|1.51|#e8dca0|-174.1|s
H2SO4|Sulfuric acid|283.5|610|1.83|#d8d8c4|-814|s
H3PO4|Phosphoric acid|315.5|680|1.88|#e2e4e4|-1284.4|s
CH3COOH|Acetic acid (vinegar)|289.8|391|1.05|#e0dcc8|-484.3|s
P2O5|Phosphorus pentoxide|613|613|2.39|#f2f2ee|-1506|
CH4|Methane|90.7|111.7|.42|#c8d8e0|-74.6|
C2H6|Ethane|90|184.6|.54|#c8d8e0|-84|
C3H8|Propane|85.5|231|.58|#c8d4dc|-103.8|
C4H10|Butane|134.9|272.7|.6|#c8d4dc|-125.7|
C8H18|Octane (gasoline)|216.4|398.8|.7|#e2c860|-250.1|
C2H4|Ethylene|104|169.4|.57|#d0dcd4|52.4|
C2H2|Acetylene|188.4|188.4|.62|#d4d8cc|227.4|
C6H6|Benzene|278.7|353.2|.877|#d8d8d0|49.1|
CH3OH|Methanol|175.6|337.8|.79|#cfe0ea|-239.2|s
C2H5OH|Ethanol|159|351.4|.789|#d4e2ea|-277.6|s
C4H8O2|Ethyl acetate|189.6|350.2|.9|#dde6d8|-480|
C3H8O3|Glycerol|291|563|1.26|#e6e2d0|-669.6|s
C6H12O6|Glucose|423|9000|1.54|#f2efe6|-1273.3|s
C12H22O11|Table sugar (sucrose)|459|9000|1.59|#f6f3ec|-2226.1|s
Wood|Wood (cellulose)|9000|9999|.6|#8a5a34|-963||C6H10O5
PE|Polyethylene plastic|390|9000|.95|#e4e8ea|-54||C2H4
Diamond|Diamond|3900|3900|3.51|#cfeaf5|1.9||C
SiO2|Silicon dioxide (sand)|1983|2503|2.65|#d9c79a|-910.7|
SiF4|Silicon tetrafluoride|183|183|1.66|#d8e0d8|-1615|
SiCl4|Silicon tetrachloride|204|331|1.48|#d8dcd0|-687|
SiC|Silicon carbide|3100|3900|3.21|#3c4a48|-65.3|
Na2SiO3|Sodium silicate glass|1361|3000|2.4|#a9d0c4|-1561|
CaSiO3|Calcium silicate (slag)|1813|3500|2.9|#a6a294|-1634.9|
CaC2|Calcium carbide|2433|2573|2.22|#6b6862|-59.8|
WC|Tungsten carbide|3143|6270|15.6|#5b5f66|-40.5|
Fe3C|Cementite (steel carbide)|1500|3300|7.69|#62666c|25.1|
Mg3N2|Magnesium nitride|1773|2500|2.71|#b8b25a|-461|
Li3N|Lithium nitride|1086|2000|1.27|#7a2f3a|-165|
AlN|Aluminium nitride|2470|2790|3.26|#c8c8bc|-318|
NaH|Sodium hydride|1073|2000|1.39|#c4c4c0|-56.3|
LiH|Lithium hydride|965|2000|.78|#c8ccd0|-90.5|
CaH2|Calcium hydride|1089|2000|1.7|#b4b4b0|-181.5|
Na2O2|Sodium peroxide|948|2000|2.8|#ece4b4|-510.9|
NaHCO3|Baking soda|900|9000|2.2|#f7f7f4|-950.8|s
NaClO|Sodium hypochlorite (bleach)|291|374|1.11|#e2eab0|-347|s
KMnO4|Potassium permanganate|900|9000|2.7|#6a1266|-837.2|s
K2MnO4|Potassium manganate|1100|9000|2.78|#1f5a3c|-1180|s
KNO2|Potassium nitrite|713|9000|1.91|#f0ecd4|-369.8|s
Fe3O4|Magnetite|1870|2900|5.17|#2e2c30|-1118.4|
FeO|Iron(II) oxide|1650|3687|5.74|#38322e|-272|
Cu2O|Copper(I) oxide|1505|2070|6|#a33a24|-168.6|
XeF2|Xenon difluoride|387|387|4.32|#e6ecf2|-163|
GaAs|Gallium arsenide|1511|3000|5.32|#5c5c68|-71|
CuZn|Brass|1190|2600|8.5|#d2ac4c|-22|
Cu3Sn|Bronze|950|2700|8.8|#a8713a|-30|
SnPb|Solder|456|2200|8.6|#9a9ea4|-3|
NiTi|Nitinol|1583|3100|6.45|#969aa2|-67|
AgAu|Electrum|1290|2700|14.5|#e0ce84|-5|
FeCr|Stainless (Fe-Cr)|1790|2900|7.6|#b4bac0|-5|
FeNi|Iron-nickel alloy|1720|3000|8.2|#a4a69e|-5|
Al2Cu|Duralumin phase|864|2700|4.35|#b4b0a8|-40|
NaK|NaK alloy|260.5|1058|.87|#ccced2|-2|
NaHg|Sodium amalgam|490|900|9|#b4b8be|-48|
TiCl4|Titanium tetrachloride|249|409|1.73|#e8e8d0|-804.2|
Soil|Soil|1983|2503|1.5|#5d4330|-910.7||SiO2
Seed|Flower seed|9000|9999|1.2|#b98a4a|-208||CH2O
BSeed|Banana seed|9000|9999|1.2|#3c2a1c|-208||CH2O
Stem|Plant stem|9000|9999|.8|#5f8f3a|-208||CH2O
Leaf|Leaf|9000|9999|.7|#3fa24a|-208||CH2O
Flower|Flower petal|9000|9999|.6|#e8609a|-208||CH2O
Dead|Dead plant|9000|9999|.6|#7d6236|-208||CH2O
Banana|Banana|9000|9999|.95|#f4d03a|-208||CH2O
TNT|TNT block|9000|9999|1.65|#c9352b|-63||C7H5N3O6
NbTi|Superconductor wire (Nb-Ti)|2300|4000|6.5|#8e94a0|-3|`;
// Oxides made by burning: element|formula|name|Hf|mp|density|color|ignition K ('-' = does not burn directly)
const OXRAW=`Li|Li2O|-597.9|1711|2.01|#f0f0ec|450
Be|BeO|-609.4|2780|3.01|#f0f0f0|1100
B|B2O3|-1273.5|723|2.46|#e8ecec|970
K|K2O|-361.5|1010|2.35|#ebe6c8|330
Mg|MgO|-601.6|3125|3.58|#f6f6f6|745
Ca|CaO|-634.9|2886|3.34|#eeeade|570
Al|Al2O3|-1675.7|2345|3.95|#eceef0|950
Sc|Sc2O3|-1908.8|2758|3.86|#f2f2f2|800
Ti|TiO2|-944|2116|4.23|#fbfbfb|1100
V|V2O5|-1550.6|963|3.36|#d98a24|900
Cr|Cr2O3|-1139.7|2708|5.22|#3f7a46|1200
Mn|MnO2|-520|1600|5.03|#2b2524|750
Fe|Fe2O3|-824.2|1838|5.24|#94401f|900
Co|CoO|-237.9|2206|6.44|#4d4f3e|1000
Ni|NiO|-239.7|2228|6.67|#5b7a4c|1100
Cu|CuO|-157.3|1599|6.31|#26221f|700
Zn|ZnO|-350.5|2247|5.61|#f4f4ec|780
Ga|Ga2O3|-1089.1|2170|5.9|#f0f0f0|900
Ge|GeO2|-580|1388|4.23|#f0f0f0|950
Se|SeO2|-225.4|613|3.95|#f0ece4|620
Rb|Rb2O|-339|773|4|#e8dc9c|290
Sr|SrO|-592|2804|4.7|#eeeee8|500
Y|Y2O3|-1905.3|2698|5.01|#f4f4f4|750
Zr|ZrO2|-1100.6|2988|5.68|#f4f4f4|500
Nb|Nb2O5|-1899.5|1785|4.6|#eeeeee|700
Mo|MoO3|-745.1|1068|4.69|#d6dcb4|800
Ru|RuO2|-305|1600|6.97|#26304a|1000
Rh|Rh2O3|-343|1370|8.2|#5c5654|1000
Pd|PdO|-85.4|1020|8.3|#3a4038|900
Ag|Ag2O|-31.1|900|7.14|#3a3230|-
Cd|CdO|-258.4|1830|8.15|#8a4a24|850
In|In2O3|-925.8|2183|7.18|#e4dc94|900
Sn|SnO2|-577.6|1903|6.95|#eeeee6|1000
Sb|Sb2O3|-708.8|929|5.2|#f2f2ee|900
Te|TeO2|-322.6|1006|5.67|#f0f0ea|750
Cs|Cs2O|-345.8|763|4.65|#dc8c30|285
Ba|BaO|-548|2196|5.72|#f0f0ea|450
Hf|HfO2|-1144.7|3031|9.68|#f2f2f2|700
Ta|Ta2O5|-2046|2145|8.2|#f2f2f2|850
W|WO3|-842.9|1746|7.16|#d8d43c|1000
Re|Re2O7|-1240|633|6.1|#e0dc80|700
Hg|HgO|-90.8|900|11.14|#d9531e|600
Tl|Tl2O|-178.7|869|9.5|#2c2a2a|500
Pb|PbO|-217.3|1161|9.53|#d8b23c|700
Bi|Bi2O3|-573.9|1090|8.9|#e6dc84|800
Ce|CeO2|-1088.7|2673|7.2|#efe6b4|430
Th|ThO2|-1226.4|3663|10|#f0f0f0|700
U|UO2|-1084.9|3138|10.97|#2e2a26|500`;
const HV={Li:1,Na:1,K:1,Rb:1,Cs:1,Fr:1,Be:2,Mg:2,Ca:2,Sr:2,Ba:2,Ra:2,Sc:3,Ti:4,V:3,Cr:3,Mn:2,Fe:3,Co:2,Ni:2,Cu:2,Zn:2,Al:3,Ga:3,Y:3,Zr:4,Nb:5,Mo:5,Tc:4,Ru:3,Rh:3,Pd:2,Ag:1,Cd:2,In:3,Sn:2,Sb:3,Hf:4,Ta:5,W:6,Re:5,Os:4,Ir:3,Pt:4,Au:3,Hg:2,Tl:1,Pb:2,Bi:3,Ge:4,Te:4,Th:4,Pa:5,U:4};
// Cations: key|symbol|charge|name|aqueous Hf|E standard V|solution colour
const CATRAW=`H|H|1|hydrogen|0|0|
NH4|NH4|1|ammonium|-132.5|9|
Li|Li|1|lithium|-278.5|-3.04|
Na|Na|1|sodium|-240.1|-2.71|
K|K|1|potassium|-252.4|-2.93|
Rb|Rb|1|rubidium|-251.2|-2.98|
Cs|Cs|1|caesium|-258.3|-3.03|
Mg|Mg|2|magnesium|-466.9|-2.37|
Ca|Ca|2|calcium|-542.8|-2.87|
Sr|Sr|2|strontium|-545.8|-2.9|
Ba|Ba|2|barium|-537.6|-2.91|
Al|Al|3|aluminium|-531|-1.66|
Cr|Cr|3|chromium(III)|-236|-.74|#3f6b62
Mn|Mn|2|manganese(II)|-220.8|-1.18|#e6b9c2
Fe|Fe|2|iron(II)|-89.1|-.44|#a5cfa6
Fe3|Fe|3|iron(III)|-48.5|.77|#c8812c
Co|Co|2|cobalt(II)|-58.2|-.28|#cf4a6c
Ni|Ni|2|nickel(II)|-54|-.26|#3fae6a
Cu|Cu|2|copper(II)|64.8|.34|#2187d6
Zn|Zn|2|zinc|-153.9|-.76|
Ag|Ag|1|silver|105.6|.8|
Cd|Cd|2|cadmium|-75.9|-.4|
Sn|Sn|2|tin(II)|-8.8|-.14|
Pb|Pb|2|lead(II)|-1.7|-.13|
Hg|Hg|2|mercury(II)|171.1|.85|`;
const ANRAW=`F|1|fluoride|-332.6|1400|2500|2.8
Cl|1|chloride|-167.2|950|1600|2.6
Br|1|bromide|-121.6|880|1500|3.6
I|1|iodide|-55.2|780|1350|4.2
OH|1|hydroxide|-230|1400|3000|2.5
NO3|1|nitrate|-207.4|600|9000|2.3
CH3COO|1|acetate|-486|560|9000|1.6
SO4|2|sulfate|-909.3|1280|9000|2.9
CO3|2|carbonate|-677.1|1500|9000|3
S|2|sulfide|33.1|1450|3000|4
PO4|3|phosphate|-1277.4|1600|9000|3.1`;
const ACID={F:'HF',Cl:'HCl',Br:'HBr',I:'HI',NO3:'HNO3',SO4:'H2SO4',PO4:'H3PO4',CH3COO:'CH3COOH'};
// measured overrides: key|Hf|mp|bp|density|color
const SOVER=`NaCl|-411.2|1074|1686|2.17|#f7f7f7
KCl|-436.5|1043|1693|1.98|#f7f7f7
LiCl|-408.6|878|1655|2.07|
NaF|-576.6|1266|1968|2.56|
NaBr|-361.1|1020|1663|3.2|
NaI|-287.8|934|1577|3.67|
KI|-327.9|954|1603|3.12|
KBr|-393.8|1007|1708|2.74|
MgCl2|-641.3|987|1685|2.32|
CaCl2|-795.4|1045|2208|2.15|
CaF2|-1228|1691|2806|3.18|#c9b8e0
BaCl2|-855|1235|1833|3.86|
AlCl3|-704.2|453|453|2.48|#eeeac4
AlF3|-1510.4|1563|1563|3.1|
FeCl3|-399.5|581|589|2.9|#5e3a1c
FeCl2|-341.8|950|1296|3.16|#cfd6b8
CuCl2|-220.1|771|1266|3.39|#5f8a34
CuSO4|-771.4|1100|9000|3.6|#2f7fd0
ZnCl2|-415.1|563|1005|2.91|
AgCl|-127|728|1820|5.56|#eeeef2
AgBr|-100.4|705|1775|6.47|#efe9c4
AgI|-61.8|831|1779|5.68|#e6dc6a
AgNO3|-124.4|485|9000|4.35|
PbCl2|-359.4|774|1223|5.85|
PbI2|-175.5|683|1145|6.16|#f2c21a
HgCl2|-224.3|549|577|5.43|
HgI2|-105.4|532|627|6.36|#dd2a1a
HgS|-58.2|856|856|8.1|#b81e22
SnCl2|-325.1|520|896|3.95|
NaOH|-425.8|591|1661|2.13|#f4f4f2
KOH|-424.6|633|1600|2.12|#f4f4f2
LiOH|-487.5|735|1197|1.46|
Ca(OH)2|-985.2|1500|3000|2.21|#f4f2ea
Mg(OH)2|-924.5|1500|3000|2.34|
Al(OH)3|-1277|1500|3000|2.42|#f0f2f4
Cu(OH)2|-449.8|1500|3000|3.37|#4aa3d8
Fe(OH)2|-569|1500|3000|3.4|#6e8f7c
Fe(OH)3|-823|1500|3000|4.25|#a4501e
Ni(OH)2|-529.7|1500|3000|4.1|#63c08a
Co(OH)2|-539.7|1500|3000|3.6|#d67f97
Cr(OH)3|-1064|1500|3000|3.1|#6f9c8a
CaCO3|-1207.6|1612|9000|2.71|#f0ede2
Na2CO3|-1130.7|1124|9000|2.54|#f6f6f6
K2CO3|-1151|1164|9000|2.43|
MgCO3|-1095.8|1500|9000|2.96|
CuCO3|-595|1500|9000|3.9|#3f9a78
KNO3|-494.6|607|9000|2.11|#f6f6f4
NaNO3|-467.9|581|9000|2.26|
NH4NO3|-365.6|443|9000|1.72|
NH4Cl|-314.4|800|9000|1.53|#f6f6f6
Na2SO4|-1387.1|1157|9000|2.66|
CaSO4|-1434.5|1730|9000|2.96|#f2f0ea
BaSO4|-1473.2|1853|9000|4.5|#fafafa
PbSO4|-920|1360|9000|6.29|
FeS|-100|1467|3000|4.84|#55503c
CuS|-53.1|1500|3000|4.76|#1e1e28
PbS|-100.4|1391|1554|7.6|#2e3036
ZnS|-206|2120|3000|4.09|#f0f0e4
CdS|-161.9|2020|3000|4.83|#f0c81e
MnS|-214.2|1880|3000|3.99|#d8a08c
Ag2S|-32.6|1109|3000|7.23|#24242a
Na2S|-364.8|1449|3000|1.86|#eadfb0
TiCl4|-804.2|249|409|1.73|#e8e8d0
SnI2|-143.5|593|987|5.28|#d04a1e
BiI3|-100|681|815|5.78|#2c2420`;
// Hand-written reactions (coefficients are balanced automatically). T = ignition/onset K
const RXRAW=`H2+O2>H2O|T=850|r=.9
H2O>H2+O2|T=4000
CO2>CO+O2|T=3800
CO+O2>CO2|T=880
C+O2>CO2|T=900|r=.25
C+CO2>CO|T=1150|r=.2
Diamond>C|T=2000
Diamond+O2>CO2|T=1100
S+O2>SO2|T=505|r=.4
P+O2>P2O5|T=310|r=.5
Na+O2>Na2O2|T=420
Si+O2>SiO2|T=1500
FeO+O2>Fe2O3|T=650
Fe+O2>Fe2O3|T=285|r=.004|cat=H2O
N2+O2>NO|T=2900|r=.1
NO+O2>NO2|T=250
NO2+H2O+O2>HNO3|T=280
SO2+O2>SO3|T=700|cat=V2O5
SO2+O2>SO3|T=700|cat=Pt
SO3>SO2+O2|T=1250
SO3+H2O>H2SO4|T=270
P2O5+H2O>H3PO4|T=270
NH3+O2>NO+H2O|T=1050|cat=Pt
NH3+O2>N2+H2O|T=924
N2+H2>NH3|T=670|max=820|cat=Fe
NH3>N2+H2|T=900|cat=Fe
NH3>N2+H2|T=1500
H2+F2>HF|T=200|r=.9
H2+Cl2>HCl|T=500|r=.9
H2+Br2>HBr|T=600
H2+I2>HI|T=700
HI>H2+I2|T=1000
H2+S>H2S|T=570
H2S+O2>SO2+H2O|T=533
H2S+SO2>S+H2O|T=480
F2+H2O>HF+O2|T=270
HF+SiO2>SiF4+H2O|T=290
Si+Cl2>SiCl4|T=600
SiCl4+H2O>SiO2+HCl|T=280
SiCl4+H2>Si+HCl|T=1300
Xe+F2>XeF2|T=670
XeF2+H2O>Xe+HF+O2|T=280
H2O2>H2O+O2|T=285|r=.5|cat=MnO2
H2O2>H2O+O2|T=420
O3>O2|T=470
C+H2O>CO+H2|T=1100|r=.2
CH4+H2O>CO+H2|T=1050|cat=Ni
CO+H2>CH3OH|T=520|max=640|cat=Cu
C2H4+H2>C2H6|T=420|cat=Ni
C2H2+H2>C2H4|T=380|cat=Pd
C2H4+H2O>C2H5OH|T=570|max=640|cat=H3PO4
C2H5OH>C2H4+H2O|T=650|cat=Al2O3
C2H5OH+O2>CH3COOH+H2O|T=480|max=620|cat=Cu
CH3COOH+C2H5OH>C4H8O2+H2O|T=340|r=.1|cat=H2SO4
C2H2>C6H6|T=870|r=.1
CH4>C+H2|T=1500
C2H4>PE|T=400|cat=TiCl4
PE>C2H4|T=720|r=.05
C12H22O11>C+H2O|T=295|r=.15|cat=H2SO4
C12H22O11>C+H2O|T=480|r=.05
C6H12O6>C+H2O|T=480|r=.05
Wood>C+H2O|T=560|r=.05
Seed>C+H2O|T=580|r=.04
BSeed>C+H2O|T=580|r=.04
Stem>C+H2O|T=600|r=.04
Leaf>C+H2O|T=560|r=.04
Flower>C+H2O|T=560|r=.04
Dead>C+H2O|T=540|r=.04
Banana>C+H2O|T=600|r=.04
TNT>N2+H2O+CO+C|T=513|r=1
CaC2+H2O>C2H2+Ca(OH)2|T=280
CaO+C>CaC2+CO|T=2200
CaO+H2O>Ca(OH)2|T=275
Na2O2+H2O>NaOH+O2|T=275
Na2O2+CO2>Na2CO3+O2|T=290
Li2O+H2O>LiOH|T=275
K2O+H2O>KOH|T=270
Rb2O+H2O>RbOH|T=270
Cs2O+H2O>CsOH|T=270
SrO+H2O>Sr(OH)2|T=275
BaO+H2O>Ba(OH)2|T=275
MgO+H2O>Mg(OH)2|T=360
Li+H2O>LiOH+H2|T=285|r=.06
Na+H2O>NaOH+H2|T=275|r=.35
K+H2O>KOH+H2|T=265|r=.7
Rb+H2O>RbOH+H2|T=255|r=.9
Cs+H2O>CsOH+H2|T=230|r=1
Ca+H2O>Ca(OH)2+H2|T=285|r=.08
Sr+H2O>Sr(OH)2+H2|T=280|r=.15
Ba+H2O>Ba(OH)2+H2|T=280|r=.2
Mg+H2O>MgO+H2|T=700
Al+H2O>Al2O3+H2|T=1150
Zn+H2O>ZnO+H2|T=1000
Fe+H2O>Fe3O4+H2|T=900|r=.2
NaH+H2O>NaOH+H2|T=260
LiH+H2O>LiOH+H2|T=260
CaH2+H2O>Ca(OH)2+H2|T=260
Mg3N2+H2O>Mg(OH)2+NH3|T=275
Li3N+H2O>LiOH+NH3|T=275
Na+H2>NaH|T=520
Li+H2>LiH|T=870
Ca+H2>CaH2|T=600
Mg+N2>Mg3N2|T=1050
Li+N2>Li3N|T=320|r=.02
Al+N2>AlN|T=1500
Mg+CO2>MgO+C|T=900
Na+CO2>Na2CO3+C|T=800
CO2+Ca(OH)2>CaCO3+H2O|T=275
CO2+NaOH>Na2CO3+H2O|T=275|r=.1
CO2+KOH>K2CO3+H2O|T=275|r=.1
CO2+Ba(OH)2>BaCO3+H2O|T=275
CO2+CaO>CaCO3|T=600|max=1050
CO2+Na2CO3+H2O>NaHCO3|T=280|max=350|r=.05
NaHCO3>Na2CO3+CO2+H2O|T=430|r=.2
CaCO3>CaO+CO2|T=1113
MgCO3>MgO+CO2|T=800
SrCO3>SrO+CO2|T=1450
BaCO3>BaO+CO2|T=1600
ZnCO3>ZnO+CO2|T=570
CuCO3>CuO+CO2|T=560
FeCO3>FeO+CO2|T=700
PbCO3>PbO+CO2|T=590
NiCO3>NiO+CO2|T=650
CoCO3>CoO+CO2|T=650
CdCO3>CdO+CO2|T=650
Ag2CO3>Ag2O+CO2|T=480
Li2CO3>Li2O+CO2|T=1600
Ca(OH)2>CaO+H2O|T=800
Mg(OH)2>MgO+H2O|T=620
Sr(OH)2>SrO+H2O|T=980
Al(OH)3>Al2O3+H2O|T=570
Cu(OH)2>CuO+H2O|T=400
Fe(OH)3>Fe2O3+H2O|T=560
Fe(OH)2+O2+H2O>Fe(OH)3|T=295|r=.03
Zn(OH)2>ZnO+H2O|T=420
Ni(OH)2>NiO+H2O|T=530
Co(OH)2>CoO+H2O|T=460
Cd(OH)2>CdO+H2O|T=500
Pb(OH)2>PbO+H2O|T=420
Cr(OH)3>Cr2O3+H2O|T=650
CuSO4>CuO+SO3|T=920
ZnSO4>ZnO+SO3|T=1050
Al2(SO4)3>Al2O3+SO3|T=1040
Cu(NO3)2>CuO+NO2+O2|T=530
Pb(NO3)2>PbO+NO2+O2|T=740
AgNO3>Ag+NO2+O2|T=715
KNO3>KNO2+O2|T=950|r=.05
NH4Cl>NH3+HCl|T=611
NH4Cl+Ca(OH)2>NH3+CaCl2+H2O|T=420
(NH4)2CO3>NH3+CO2+H2O|T=331
KMnO4>K2MnO4+MnO2+O2|T=515
HgO>Hg+O2|T=773
Ag2O>Ag+O2|T=553
CuO>Cu2O+O2|T=1350
Fe2O3+C>Fe+CO2|T=1200|r=.2
Fe2O3+CO>Fe+CO2|T=950
Fe3O4+CO>Fe+CO2|T=1000
Fe3O4+C>Fe+CO2|T=1250
FeO+CO>Fe+CO2|T=1000
FeO+C>Fe+CO|T=1250
CuO+C>Cu+CO2|T=900
CuO+H2>Cu+H2O|T=520
CuO+CO>Cu+CO2|T=560
Cu2O+C>Cu+CO2|T=950
PbO+C>Pb+CO|T=900
ZnO+C>Zn+CO|T=1250
SnO2+C>Sn+CO|T=1150
NiO+C>Ni+CO|T=1000
NiO+H2>Ni+H2O|T=600
CoO+H2>Co+H2O|T=650
MnO2+C>Mn+CO|T=1500
Fe2O3+H2>Fe+H2O|T=800
WO3+H2>W+H2O|T=1050
MoO3+H2>Mo+H2O|T=1150
SiO2+C>Si+CO|T=2100
SiO2+Mg>Si+MgO|T=900
MgO+C>Mg+CO|T=2300
Fe2O3+Al>Al2O3+Fe|T=1200
Cr2O3+Al>Al2O3+Cr|T=1200
TiO2+C+Cl2>TiCl4+CO|T=1200
TiCl4+Mg>Ti+MgCl2|T=1050
TiCl4+H2O>TiO2+HCl|T=275
AlCl3+H2O>Al(OH)3+HCl|T=520
PbS+O2>PbO+SO2|T=950
ZnS+O2>ZnO+SO2|T=1100
FeS+O2>Fe2O3+SO2|T=900
CuS+O2>CuO+SO2|T=850
HgS+O2>Hg+SO2|T=850
CaO+SiO2>CaSiO3|T=1500
Na2CO3+SiO2>Na2SiO3+CO2|T=1150
Si+C>SiC|T=1800
W+C>WC|T=1750
Fe+C>Fe3C|T=1300|r=.1
Cl2+NaOH>NaCl+NaClO+H2O|T=275
NaClO>NaCl+O2|T=380|r=.05
Cu+H2SO4>CuSO4+SO2+H2O|T=450
FeCl2+Cl2>FeCl3|T=290
FeCl3+Cu>FeCl2+CuCl2|T=285|w=1
Hg+S>HgS|T=310|r=.05
Al+Br2>AlBr3|T=290
Al+I2>AlI3|T=300|cat=H2O
Zn+I2>ZnI2|T=300|cat=H2O
Ga+As>GaAs|T=1200
Cu+Zn>CuZn|T=700|w=1
Cu+Sn>Cu3Sn|T=700|w=1
Sn+Pb>SnPb|T=500|w=1
Ni+Ti>NiTi|T=1600|w=1
Ag+Au>AgAu|T=1240|w=1
Fe+Cr>FeCr|T=1750|w=1
Fe+Ni>FeNi|T=1700|w=1
Nb+Ti>NbTi|T=1940|w=1
Al+Cu>Al2Cu|T=900|w=1
Na+K>NaK|T=300
Na+Hg>NaHg|T=290`;
const FUELS={CH4:810,C2H6:745,C3H8:743,C4H10:678,C8H18:530,C2H4:723,C2H2:578,C6H6:771,CH3OH:737,C2H5OH:638,C4H8O2:700,CH3COOH:758,C3H8O3:643,C6H12O6:660,C12H22O11:650,PE:640,Wood:570,Seed:560,BSeed:560,Stem:600,Leaf:540,Flower:540,Dead:520,Banana:620};
const ELEC=`H2O>H2+O2
NaCl+H2O>NaOH+H2+Cl2
KCl+H2O>KOH+H2+Cl2
CuSO4+H2O>Cu+O2+H2SO4
CuCl2>Cu+Cl2
HCl>H2+Cl2
O2>O3
AgNO3+H2O>Ag+O2+HNO3
Al2O3>Al+O2|m
NaCl>Na+Cl2|m
KCl>K+Cl2|m
LiCl>Li+Cl2|m
MgCl2>Mg+Cl2|m
CaCl2>Ca+Cl2|m
BaCl2>Ba+Cl2|m
ZnCl2>Zn+Cl2|m
PbI2>Pb+I2|m
NaOH>Na+O2+H2O|m`;
