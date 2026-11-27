# Assembly and mounting guide (prototype)

> For prototype builds and for the setup wizard's mounting step. Dimensions come from
> `hardware/enclosure/enclosure.py` (`make enclosure` regenerates the STL/STEP files in `hardware/enclosure/out/`).
> StillHot is a reminder, not a certified safety device.

## A. Build a prototype (about 30 minutes)

You need the parts in `hardware/bom.csv`, a 3D printer (PETG), a soldering iron, and a USB-C cable.

1. **Print** `shell.stl`, `base.stl`, `button.stl` and `battery_door.stl` in PETG (0.2 mm layers, 3 walls). Print the shell bottom-down so the angled sensor window needs no supports.
2. **Flash the firmware.** Connect the ESP32-C3 module over USB, run `make firmware-sync` (this copies the shared detector into `firmware/lib/`), then copy `firmware/` to the board with `mpremote cp -r firmware/* :`.
3. **Wire the board** following `hardware/wiring.svg` and `hardware/schematic.md`. Put the MLX90614 on the board's underside so it sits in the angled window. The window holds it at `sensor_tilt_deg` (15° by default).
4. **Seat the sensor gasket** around the MLX90614 can. It keeps cooking grease out of the window.
5. **Fit the PIR** behind the round lens opening, and the light pipe into the small hole near the front edge.
6. **Insert 2×AAA** cells in the holder and close the battery door on the back.
7. **Press the button cap** into the front hole. It should click with light pressure.
8. **Close the shell** onto the base lip. Plug in USB-C. The light glows green, then the device appears in the setup wizard.
9. **Self-test.** Hold a mug of hot water about 20 cm under the window: the detector should report `HEATING` within ~30 s (watch `mpremote` or the simulator's backend mode).

## B. Mount it (for families: about 2 minutes, no tools)

1. **Pick the spot:** under the range hood, centred over the burners you use most. If there's no hood, use the underside of the cabinet above the stove.
2. **Height:** 55–75 cm above the cooktop. Closer than 50 cm gets too much steam and heat; farther than 80 cm gives a weaker reading.
3. **Clean** the surface with the included alcohol wipe and let it dry.
4. **Peel and stick** the base. Press firmly for 30 seconds.
5. **Click the device into the base** at the angle the setup wizard suggests (click stops every 5°). The window should face the burners and the button the front.
6. **Aim check:** in the setup wizard, turn one burner on for 30 seconds and watch the signal meter. Aim for "Good" or "Great". If the back burners are out of view, tilt back; if the front ones are, tilt forward.
7. **Show your parent** the big button: pressing it means "I'm here". Explain that it doesn't turn off the stove.

## C. Battery swap

Slide the device forward off its base, open the battery door with a fingernail, and replace both AAA cells. The family app shows "battery low" well before they run out.

## D. Removal

Twist the base off slowly; the heat-rated pad releases cleanly from most enamel and stainless surfaces.
