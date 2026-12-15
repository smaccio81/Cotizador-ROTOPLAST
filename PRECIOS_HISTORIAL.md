# Historial de precios del cotizador

Registro de cada actualización de la lista base de precios (USD, sin IVA).
Formato: costo (unitario distribuidor) / precio (sugerido venta).

---

## 2026-12-15 — Alta conductos por metro para Siroco

Van por medida (ancho x alto, editable en pantalla) y no por diámetro: la boca del Siroco es rectangular.

| Ítem | Costo | Precio x metro | Origen |
|---|---|---|---|
| Conducto ROTO 155 Siroco, 600x600 mm | sin dato | 426 | Cotización Ecoaires C-260119 (cód. 10600155) |
| Conducto ROTO 85 Siroco, 600x600 mm | sin dato | sin dato | Falta precio |
| Conducto ROTO 115 Siroco, 800x800 mm | sin dato | sin dato | Falta precio |

Medidas del 85 y 115: primer tramo del dibujo del manual de fábrica (ilustrativo, no es dimensionamiento).

---

## 2026-11-22 — Lista Ecoaires SETIEMBRE 2026 "NEW" (altas)

Fuente: `Listas de precios/Simple Clima Lista de precios Setiembre 2026 NEW Distribuidor.pdf`.
Sin cambios de precio en lo ya cargado (no se cambió `PRICES_BASE_VERSION`).

| Equipo nuevo | Costo | Precio sugerido | Datos técnicos |
|---|---|---|---|
| ROTO 70 Confort Touch M/F 220V (cód. 2615176) | 3.007 | 4.661 | Ficha fábrica 2026 "70 Touch" |
| Extractor EXA 60 Estándar M/F 220V (sin código) | 847 | 1.228 | Ficha fábrica 2024 "EX 60" (13.000 m³/h, 0,55 kW; en la ficha 2026 lo reemplaza el EX 60 Sense de 14.000) |
| Extractor EXA 160 Estándar T/F 380V (cód. 2618746) | 1.852 | 2.685 | Igual al 160 Estándar 220V |

Datos técnicos corregidos contra la ficha de fábrica 2026 (v14.0, 11/03/2026), sin tocar precios:
ROTO 190 (medidas 2930×2090×1160, abertura 1570×1570, 243 kg) · ROTO 140 (2,0 kW) ·
ROTO 60 (cuerpo 880×880) · Central 300 (3900×3900, boca 1400×1400, 1700 kg) ·
ROTO 155 12,5cv (64.000 m³/h, largo 1850, 425 kg) · Portátil 59 (0,58 kW, 2230×870×530, 55,5 kg, 24 m) ·
flechas portátiles 55 (25 m), 58 (18 m), 47 (20 m), 42 y 38 (10 m) · Portátil 46 (0,23 kW) ·
Centrífugo 390 (prof. 700, 69 kg) · EXA 80 y Ventilador 80 (0,75 kW).
ROTO 60: Seba confirmó que es el Confort Touch → datos de la ficha 2024 "60 Touch" (0,45 kW, flecha 20 m),
no los del 60 Sense de la ficha 2026 (0,63 kW, 26 m).

Pendiente:
- La lista ahora trae conducto de bajada Ø130 a USD 550 (app: 350, ítem propio) — Seba decidió dejarlo en 350 (22/11/2026).
---

## 2026-10-28 — Alta Ventilador Portátil 80 / 100 / 140 / 160

Mismo producto que el EXA Touch sin persiana y con ruedas (dato interno, no se
comunica al cliente). Costo y precio = EXA Touch del mismo tamaño: **si cambia
el EXA Touch, actualizar también el ventilador.**

---

## 2026-09-11 — Lista Ecoaires SETIEMBRE 2026

Fuente: `Listas de precios/Simple Clima Lista de precios Setiembre 2026 Distribuidor.pdf`
(Rosario, 1 de setiembre de 2026). Validado por Seba el 11/09/2026.

| Equipo | Costo | Precio sugerido |
|---|---|---|
| ROTO 155 Siroco (12,5cv) 380V | = 16.347 | 21.251 → **22.068** |
| ROTO 155 Siroco (7,5cv) 380V | = 12.851 | 16.706 → **17.349** |
| ROTO 155 Siroco (7,5cv) 220V | = 12.708 | 16.520 → **17.156** |
| Portátil ROTO 59 | 2.092 → **1.870** | 3.033 → **2.712** |
| Portátil ROTO 47 | 799 → **714** | 1.159 → **1.035** |
| Portátil ROTO 38 | 213 → **224** | 309 → **325** |
| Rejilla difusora ROTO 150 Techo | 251 → **295** | 389 → **457** (estaba cargada con el precio de la del 110) |
| Extractor EXA 80 Estándar | = 1.235 | 1.971 → **1.791** (confirmado por Seba) |

Sin cambios: resto de pared/techo/siroco/centrales, portátiles 55/58/52/46/42,
extractores EXA estándar 160/140/100, todos los Touch c/persiana y centrífugos.
Conductos de bajada y estructuras de anclaje: ítems propios, fuera de lista Ecoaires.

Notas de la lista de septiembre:
- ROTO 59 y ROTO 47 figuran "disponible p/venta en setiembre 26".
- ROTO 150 y 110 Techo en 380V: "solo x pedido especial" (sin precio).
- Ecoaires rotula "Central Evaporativa 200 (100cv)" a la de 300.000 m³/h
  (la app la mantiene como Central 300 100cv, mismos precios).

---

## 2026-05 — Lista base original

Fuente: `LISTA PRECIOS ROTOPLAST con.xlsx` (mayo 2026). Valores cargados
al crear el cotizador; ver git history para el detalle.
