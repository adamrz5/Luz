//! Reproducible pixel bulb, no raster source or external dependencies.
//! Run from the repository root: rustc tools/generate-icon.rs -o <temp exe>; run it.
use std::{fs, io};

fn pixel(x: usize, y: usize) -> bool {
    let rows = [
        "      ##      ",
        "  #        #  ",
        "     ####     ",
        "   ##    ##   ",
        "  #  #     #  ",
        "  # #      #  ",
        "# #        # #",
        "  #        #  ",
        "   #      #   ",
        "    #    #    ",
        "    ######    ",
        "     ####     ",
        "     ####     ",
        "      ##      ",
    ];
    rows[y].as_bytes()[x] == b'#'
}

fn main() -> io::Result<()> {
    let mut svg = String::from("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 18 18\" shape-rendering=\"crispEdges\"><g fill=\"#f3f3f3\">");
    for y in 0..14 {
        for x in 0..14 {
            if pixel(x, y) {
                svg.push_str(&format!(
                    "<rect x=\"{}\" y=\"{}\" width=\"1\" height=\"1\"/>",
                    x + 2,
                    y + 2
                ));
            }
        }
    }
    svg.push_str("</g></svg>\n");
    fs::write("src-tauri/frontend/luz-mark.svg", &svg)?;

    let sizes = [16usize, 24, 32, 48, 64, 128, 256];
    let mut ico = vec![0, 0, 1, 0, sizes.len() as u8, 0];
    let mut images = Vec::new();
    let mut offset = 6 + 16 * sizes.len();
    for size in sizes {
        let mask_stride = size.div_ceil(32) * 4;
        let mut dib = Vec::new();
        for value in [40u32, size as u32, (size * 2) as u32] {
            dib.extend(value.to_le_bytes());
        }
        dib.extend(1u16.to_le_bytes());
        dib.extend(32u16.to_le_bytes());
        for value in [0u32, (size * size * 4) as u32, 0, 0, 0, 0] {
            dib.extend(value.to_le_bytes());
        }
        for y in (0..size).rev() {
            for x in 0..size {
                let gx = x * 18 / size;
                let gy = y * 18 / size;
                let lit = (2..16).contains(&gx) && (2..16).contains(&gy) && pixel(gx - 2, gy - 2);
                let shade = if lit { 243 } else { 16 };
                dib.extend([shade, shade, shade, 255]);
            }
        }
        dib.resize(dib.len() + mask_stride * size, 0);
        ico.extend([size as u8, size as u8, 0, 0]);
        ico.extend(1u16.to_le_bytes());
        ico.extend(32u16.to_le_bytes());
        ico.extend((dib.len() as u32).to_le_bytes());
        ico.extend((offset as u32).to_le_bytes());
        offset += dib.len();
        images.push(dib);
    }
    for image in images {
        ico.extend(image);
    }
    assert_eq!(ico.len(), offset);
    fs::write("src-tauri/icons/luz.ico", ico)?;
    println!("Generated SVG and ICO (7 sizes, 16–256 px).");
    Ok(())
}
