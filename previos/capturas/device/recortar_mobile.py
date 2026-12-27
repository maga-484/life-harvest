from pathlib import Path
from PIL import Image, ImageOps

# Proporciones calculadas sobre la captura de 1080 × 2400
CORTE_ARRIBA = 0.104   # Equivale aproximadamente a y = 250
CORTE_ABAJO = 0.908    # Equivale aproximadamente a y = 2180
ANCHO_FINAL = 630

origen = Path(".")
destino = origen / "recortadas"
destino.mkdir(exist_ok=True)

for ruta in sorted(origen.glob("*.png")):
    try:
        with Image.open(ruta) as imagen:
            imagen = ImageOps.exif_transpose(imagen)
            ancho, alto = imagen.size

            if alto <= ancho:
                print(f"OMITIDA por ser horizontal: {ruta.name}")
                continue

            y_arriba = round(alto * CORTE_ARRIBA)
            y_abajo = round(alto * CORTE_ABAJO)

            recorte = imagen.crop((
                0,
                y_arriba,
                ancho,
                y_abajo,
            ))

            alto_final = round(
                recorte.height * ANCHO_FINAL / recorte.width
            )

            recorte = recorte.resize(
                (ANCHO_FINAL, alto_final),
                Image.Resampling.LANCZOS,
            )

            salida = destino / f"{ruta.stem}-mobile.png"
            recorte.save(salida)

            print(
                f"OK: {ruta.name} -> {salida} "
                f"({ANCHO_FINAL}×{alto_final})"
            )

    except Exception as error:
        print(f"ERROR con {ruta.name}: {error}")

print("\nProceso terminado.")