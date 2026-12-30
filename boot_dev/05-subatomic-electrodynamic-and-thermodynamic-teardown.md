# 05 — Sub-Atomic, Electrodynamic & Thermodynamic Teardown of a Single Boot.dev Execution Cycle

> **Methodological Note**: Software, OS kernels, instruction sets (ISA), TCP/IP stacks, and SQL grammars are purely logical abstractions over physical reality. This document models **from first principles** (condensed-matter physics, Maxwell's electrodynamics, coherent photonics, quantum tunneling, and statistical mechanics) the physical execution of one Boot.dev cycle:
> `(1) Browser CodeMirror edit & Wasm execution` -> `(2) Optical transport to GCP` -> `(3) GKE go build Wasm compilation` -> `(4) Cloud SQL PostgreSQL WAL commit`.
> Representative physical parameters are cited strictly at standard cutting-edge semiconductor (`3nm/2nm GAAFET`), `PCIe 5.0/6.0` + `DDR5`, `1550 nm` coherent submarine fiber, and `TLC 3D NAND` engineering regimes.

---

## 1. Transistor Quantum Physics: 3nm/2nm GAAFET & FinFET Switching

When V8's TurboFan JIT dispatches a browser Wasm memory load (`mov eax, [r14 + rdi]`) or a GCP server core executes `go build` SSA passes, the atomic switching unit is a **Gate-All-Around Nanosheet FET (GAAFET)** (or multi-fin FinFET) with effective gate length $L_g \approx 12\text{ nm}$:

1. **Bandgap Engineering & Inversion Channel Formation**:
   - The stacked $\text{Si}$ nanosheet channel lies surrounded on all four sides by an ultrathin (~$0.5\text{ nm}$) interfacial $\text{SiO}_2$ layer and a high-$\kappa$ hafnium dioxide ($\text{HfO}_2$, $\varepsilon_r \approx 20\text{–}25$) gate dielectric topped by work-function-tuned metal ($\text{TiN}/\text{W}$).
   - Raising gate voltage above threshold ($V_{GS} > V_{th} \approx 0.25\text{ V}$) bends the silicon conduction band edge $E_C$ downward below the quasi-Fermi level $E_F$ near the oxide interface, inducing a quantized 2D electron gas (inversion layer, $n_s \sim 10^{13}\text{ cm}^{-2}$) bridging heavily $n^+$-doped epitaxial $\text{Si:P}$ source/drain stressors.
2. **Quasi-Ballistic Transport & Quantum Tunneling Leakage**:
   - At $L_g \approx 12\text{ nm}$, the channel length approaches the electron phonon mean free path ($\lambda_{\text{mfp}} \approx 5\text{–}10\text{ nm}$ in strained $\text{Si}$), yielding quasi-ballistic carrier velocities ($v_{\text{inj}} \approx 1.2\times 10^7\text{ cm/s}$).
   - In the off-state ($V_{GS} = 0$), source-to-drain barrier thickness is narrow enough that evanescent electron wavefunctions decay across the potential barrier rather than vanishing, creating **quantum tunneling + thermionic subthreshold leakage ($I_{\text{off}}$)** proportional to $\exp(-\frac{2}{\hbar}\int \sqrt{2m^*(V(x)-E)}\,dx)$.
3. **Dynamic Switching Power & Interconnect RC**:
   - Every clock tick ($f_{\text{clk}} \approx 4.5\text{–}5.2\text{ GHz}$) charges and discharges femtofarad-scale gate + ruthenium/cobalt/copper M0–M2 local wire capacitances ($C_{\text{load}}$):
     $$P_{\text{dyn}} = \alpha \, C_{\text{load}} \, V_{DD}^2 \, f_{\text{clk}}$$
     where $\alpha \approx 0.1\text{–}0.25$ is the instruction switching activity factor and $V_{DD} \approx 0.65\text{–}0.80\text{ V}$.
4. **Power Delivery Network (PDN) & $di/dt$ Voltage Droop**:
   - When 64 server cores wake simultaneously from `C1/C6` sleep states into vectorized SSA compilation or `AVX-512` checksums, current surges with slew rate $\frac{di}{dt} > 500\text{ A}/\mu\text{s}$.
   - Left unmitigated across package trace inductance ($L_{\text{loop}} \sim 10\text{–}50\text{ pH}$), Faraday's law produces destructive **first-droop collapse**:
     $$\Delta V = L_{\text{loop}} \frac{di}{dt} + I \cdot R_{\text{PDN}}$$
   - A tiered hierarchy damps distinct frequency bands: motherboard multi-phase buck VRMs handle $\text{kHz–100 kHz}$ transients, board ceramic MLCCs cover $\text{1–20 MHz}$, while package-embedded **MIM (Metal-Insulator-Metal) capacitors** and high-density C4 flip-chip micro-bumps supply localized coulomb charge over nanosecond timescales before Phase-Locked Loops (PLLs) suffer clock-stretching setup violations.

---

## 2. Interconnect Electrodynamics & PCB Transmission Line Physics

Moving PostgreSQL WAL pages from CPU SerDes pins to DDR5 DIMMs (`~6.4 GT/s`) or PCIe Gen5/Gen6 NVMe controllers (`32 GT/s NRZ` / `64 GT/s PAM4`) turns copper PCB traces into microwave transmission waveguides:

1. **Distributed $RLGC$ Impedance ($Z_0 \approx 85\,\Omega$ Differential)**:
   - On low-loss Megtron-6 / FR-4 substrates, electromagnetic energy travels not *inside* the copper lattice, but in the **Poynting flux ($\vec{S} = \vec{E} \times \vec{H}$) inside the dielectric** between signal pair and reference ground plane:
     $$Z_0(\omega) = \sqrt{\frac{R(\omega) + j\omega L}{G(\omega) + j\omega C}} \approx 85\,\Omega \quad (\text{PCIe diff.})$$
2. **Skin Effect & Dielectric Loss Tangent**:
   - At Nyquist frequency $f = 16\text{ GHz}$ (PCIe 5.0 32 GT/s NRZ), time-varying magnetic fields induce eddy currents cancelling interior current flow, confining conduction to a surface **skin depth** $\delta = \sqrt{\frac{\rho}{\pi \mu f}} \approx 0.5\,\mu\text{m}$ in copper—increasing effective series resistance as $R \propto \sqrt{f}$.
   - Simultaneously, dipolar relaxation in resin/glass-weave dielectrics introduces frequency-linear attenuation proportional to loss tangent $\tan\delta$ ($\alpha_d \propto f \sqrt{\varepsilon_r} \tan\delta$), smearing sharp rectangular bits via **Inter-Symbol Interference (ISI)** until the passive channel eye diagram collapses completely.
3. **CTLE + DFE Active Equalization**:
   - Receiver silicon restores the closed eye using a **CTLE (Continuous-Time Linear Equalizer)** high-pass peaking stage (amplifying attenuated Nyquist frequencies by $+10\text{–}15\text{ dB}$) followed by a multi-tap **DFE (Decision Feedback Equalizer)** subtracting weighted post-cursor voltage contributions of previously decided bits without amplifying cross-talk noise.

---

## 3. Submarine Optical Fiber & Coherent Photonic Transport

When `POST /v1/compile/go` or `POST /v1/lessons/:id/` leaves the learner's ISP metro ring toward Google Cloud across terrestrial/submarine fiber:

1. **Waveguide Confinement ($\text{LP}_{01}$ Mode)**:
   - Laser diodes modulate **1550 nm C-band infrared photons** ($E_{\gamma} = h\nu \approx 0.80\text{ eV}$) down single-mode silica fiber ($\sim 8.2\,\mu\text{m}$ $\text{GeO}_2$-doped $\text{SiO}_2$ core $n_1 \approx 1.468$, pure $\text{SiO}_2$ cladding $n_2 \approx 1.463$). Total internal reflection sustains only the fundamental $\text{LP}_{01}$ spatial transverse mode ($\sim 0.18\text{ dB/km}$ Rayleigh-scattering floor).
2. **Dispersion & Nonlinear Impairments**:
   - **Chromatic Dispersion ($D \approx 17\text{ ps}/(\text{nm}\cdot\text{km})$)**: Group velocity $v_g(\lambda)$ varies with optical wavelength, spreading symbol energy across adjacent time slots.
   - **PMD (Polarization Mode Dispersion)**: Micro-birefringence from thermal/mechanical fiber asymmetry splits orthogonal polarizations ($\Delta \tau_{\text{PMD}} \propto \sqrt{L}$).
   - **Kerr Self-Phase Modulation (SPM)**: High optical intensity alters refractive index ($n(I) = n_0 + n_2 I$), coupling amplitude fluctuations into phase noise.
3. **EDFAs & Coherent 64-QAM DSP**:
   - Every ~80 km, **EDFAs (Erbium-Doped Fiber Amplifiers)** inject continuous-wave **980 nm pump photons**, exciting $\text{Er}^{3+}$ ions to a metastable upper level where passing 1550 nm signal photons trigger **coherent stimulated emission** directly in the optical domain (bypassing O-E-O regeneration) alongside broadband ASE noise.
   - At the landing receiver, local oscillator lasers perform dual-polarization coherent mixing into balanced photodiodes + high-speed ADCs; Coherent DSP digitally inverts chromatic dispersion/PMD, demodulates **DP-64QAM** constellations, and decodes **soft-decision LDPC** frames operating within ~1–2 dB of the **Shannon-Hartley channel capacity**:
     $$C = B \log_2(1 + \text{SNR})$$

---

## 4. DRAM Capacitor Quantum Leakage & Cosmic-Ray Soft Errors

PostgreSQL's `shared_buffers` holds active student rows inside server **DDR5 DRAM** 1T1C (one-transistor, one-capacitor) arrays:

1. **Femtocoulomb Charge Retention & Refresh**:
   - Each bit stores merely **~15,000 electrons ($\approx 2.4\text{ fC}$)** inside an extreme high-aspect-ratio (~60:1) $\text{ZrO}_2/\text{Al}_2\text{O}_3/\text{ZrO}_2$ dielectric cylinder.
   - Subthreshold access-FET leakage and **GIDL (Gate-Induced Drain Leakage)** bleed charge continuously, forcing memory controllers to issue per-row refresh cycles every **$t_{\text{REFI}} = 3.9\,\mu\text{s}$** (complete array within $32\text{ ms}$) before voltage swing drops below differential sense-amplifier resolution ($\Delta V_{\text{BL}} \approx 40\text{ mV}$).
2. **Atmospheric Neutron SEUs & Hardware ECC**:
   - Secondary high-energy neutrons (~10 MeV–GeV from cosmic-ray atmospheric cascades) penetrate data center roofs and undergo inelastic nuclear spallation with $\text{Si}$ nuclei, liberating dense $e^-h^+$ charge tracks ($Q_{\text{collect}} > Q_{\text{crit}}$) that flip stored capacitor charge mid-transaction.
   - To prevent silent state corruption of PostgreSQL tuple visibility headers (`t_infomask` / `xmin` / XP counts), DDR5 stacks **On-Die Hamming SEC-DED ECC** inside every DRAM chip *plus* multi-chip **Chipkill/SECDED** in the Xeon/EPYC IMC, scrubbing single-bit upsets in hardware before software reads dirty cache lines.

---

## 5. NVMe 3D NAND Quantum Tunneling & Thermodynamic Entropy

When `COMMIT` executes `fdatasync()` on the PostgreSQL Write-Ahead Log (`pg_wal`), bits cross from volatile silicon into non-volatile **3D TLC NAND**:

1. **Fowler-Nordheim Quantum Tunneling & Charge-Trap Cells**:
   - High wordline programming pulses ($V_{\text{pgm}} \approx 18\text{–}22\text{ V}$) generate an electric field $E \approx 20\text{ MV/cm}$ across a ~7 nm **$\text{SiO}_2/\text{Si}_3\text{N}_4/\text{SiO}_2$ (ONO)** tunnel oxide, thinning the trapezoidal barrier into a triangle so electrons tunnel quantum-mechanically from channel into $\text{Si}_3\text{N}_4$ charge-trap traps:
     $$J = A E^2 \exp\!\left(-\frac{B}{E}\right)$$
   - Incremental Step Pulse Programming (ISPP) places discrete trapped-charge packets into **8 quantized threshold-voltage ($V_{th}$) lobes** (3 bits/cell TLC), while controller LDPC DSP tracks lateral trap migration and neighbor-wordline capacitive coupling shifts.
2. **Landauer's Principle & Data Center Thermodynamics**:
   - Logically irreversible bit erasure/overwrite in CMOS logic & NAND erases information entropy $\Delta S = k_B \ln 2$, imposing the fundamental **Landauer thermodynamic lower bound** at $T = 300\text{ K}$:
     $$E_{\min} = k_B T \ln 2 \approx (1.380649\times 10^{-23})(300)(0.6931) \approx 2.87 \times 10^{-21}\text{ J/bit}$$
   - Practical 3nm CMOS transistors + PCB/network SERDES dissipate ~**$10^{-11}\text{ J/bit}$** (~10 orders of magnitude above Landauer due to interconnect $CV^2$, leakage, and noise-margin safety).
   - That irreversible Joule heat conducts across stacked silicon dies ($T_j \approx 85^\circ\text{C}$), metallic Indium solder TIM, copper vapor-chamber cold plates, and pumped chilled-water/evaporative cooling loops, radiating ultimately as low-grade infrared entropy into Earth's atmosphere.
