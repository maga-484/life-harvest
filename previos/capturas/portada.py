from pathlib import Path
from PIL import Image, ImageOps

SIZE = (630, 500)

origen = Path(".")
destino = origen / "exportadas"
destino.mkdir(exist_ok=True)

for ruta in sorted(origen.glob("*.png")):
    try:
        with Image.open(ruta) as imagen:
            imagen = ImageOps.exif_transpose(imagen)

            resultado = ImageOps.fit(
                imagen,
                SIZE,
                method=Image.Resampling.LANCZOS,
                centering=(0.5, 0.5),
            )

            salida = destino / f"{ruta.stem}-630x500.png"
            resultado.save(salida)

            print(f"OK: {ruta.name} -> {salida}")

    except Exception as error:
        print(f"ERROR con {ruta.name}: {error}")

print("\nProceso terminado.")