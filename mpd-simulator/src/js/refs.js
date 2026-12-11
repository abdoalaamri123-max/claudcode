// References for the engine models. Every DOI was resolved on Crossref and the
// standards were checked against the publishers' catalogues; nothing here is
// quoted from memory.
export const REFERENCES = [
 {
  "cite": "Zuber, N.; Findlay, J.A. (1965). Average Volumetric Concentration in Two-Phase Flow Systems. Journal of Heat Transfer, 87(4), 453-468.",
  "doi": "10.1115/1.3689137",
  "use": "Drift-flux slip of gas in the annulus (C0, drift velocity)."
 },
 {
  "cite": "Harmathy, T.Z. (1960). Velocity of large drops and bubbles in media of infinite or restricted extent. AIChE Journal, 6(2), 281-288.",
  "doi": "10.1002/aic.690060222",
  "use": "Large-bubble rise velocity used as the drift velocity."
 },
 {
  "cite": "Johnson, A.B.; White, D.B. (1991). Gas-Rise Velocities During Kicks. SPE Drilling Engineering, 6(4), 257-263.",
  "doi": "10.2118/20431-PA",
  "use": "Gas-rise velocities measured during kicks; plausibility of the migration model."
 },
 {
  "cite": "Rader, D.; Bourgoyne, A.; Ward, R. (1975). Factors Affecting Bubble-Rise Velocity Of Gas Kicks. Journal of Petroleum Technology, 27(5), 571-584.",
  "doi": "10.2118/4647-PA",
  "use": "Factors affecting bubble rise of gas kicks; inclination and mud effects."
 },
 {
  "cite": "Burkhardt, J. (1961). Wellbore Pressure Surges Produced by Pipe Movement. Journal of Petroleum Technology, 13(6), 595-605.",
  "doi": "10.2118/1546-G-PA",
  "use": "Surge and swab pressures from pipe movement (clinging factor)."
 },
 {
  "cite": "Crespo, F. et al. (2012). Surge-and-Swab Pressure Predictions for Yield-Power-Law Drilling Fluids. SPE Drilling & Completion, 27(4), 574-585.",
  "doi": "10.2118/138938-PA",
  "use": "Surge and swab for yield-power-law (Herschel-Bulkley) fluids."
 },
 {
  "cite": "Page, E.S. (1954). Continuous Inspection Schemes. Biometrika, 41(1-2), 100-115.",
  "doi": "10.1093/biomet/41.1-2.100",
  "use": "CUSUM change detection on the flow balance."
 },
 {
  "cite": "Culen, M.S. et al. (2016). Evolution of the MPD Operations Matrix: The Influx Management Envelope. SPE/IADC Managed Pressure Drilling and Underbalanced Operations Conference and Exhibition.",
  "doi": "10.2118/179191-MS",
  "use": "Influx management envelope (IME) concept and limits."
 },
 {
  "cite": "Kaasa, G. et al. (2011). Intelligent Estimation of Downhole Pressure Using a Simple Hydraulic Model. IADC/SPE Managed Pressure Drilling and Underbalanced Operations Conference & Exhibition.",
  "doi": "10.2118/143097-MS",
  "use": "Simple hydraulic model with online friction calibration (Kalman-type estimation)."
 },
 {
  "cite": "Reitsma, D. (2010). A simplified and highly effective method to identify influx and losses during Managed Pressure Drilling without the use of a Coriolis flow meter. SPE/IADC Managed Pressure Drilling and Underbalanced Operations Conference and Exhibition.",
  "doi": "10.2118/130312-MS",
  "use": "Influx and loss detection in MPD from standpipe/backpressure trends."
 },
 {
  "cite": "Zamora, M.; Roy, S.; Slater, K. (2013). Issues With the Density and Rheology of Drilling Fluids Exposed to Extreme Temperatures and Pressures. Volume 6: Polar and Arctic Sciences and Technology; Offshore Geotechnics; Petroleum Technology Symposium.",
  "doi": "10.1115/OMAE2013-11428",
  "use": "Mud density changes with temperature and pressure (HPHT PVT)."
 },
 {
  "cite": "Badrouchi, F.; Rasouli, V.; Badrouchi, N. (2022). Impact of hole cleaning and drilling performance on the equivalent circulating density. Journal of Petroleum Science and Engineering, 211, 110150.",
  "doi": "10.1016/j.petrol.2022.110150",
  "use": "Cuttings loading and hole cleaning effect on ECD."
 },
 {
  "cite": "Mahdianfar, H.; Pavlov, A.; Aamo, O.M. (2013). Joint unscented Kalman filter for state and parameter estimation in Managed Pressure Drilling. 2013 European Control Conference (ECC), 1645-1650.",
  "doi": "10.23919/ECC.2013.6669753",
  "use": "Joint state and parameter estimation for MPD."
 },
 {
  "cite": "Hampel, F.R. (1974). The Influence Curve and its Role in Robust Estimation. Journal of the American Statistical Association, 69(346), 383-393.",
  "doi": "10.1080/01621459.1974.10482962",
  "use": "Median/MAD robust outlier test used for spike removal in live data."
 }
];
export const STANDARDS = [
 {
  "cite": "API RP 92M, Managed Pressure Drilling Operations with Surface Back-pressure, 1st ed., American Petroleum Institute, 2017 (errata/addendum 2023).",
  "doi": "",
  "use": "MPD operations matrix and influx response."
 },
 {
  "cite": "API RP 13D, Rheology and Hydraulics of Oil-well Drilling Fluids, 7th ed., American Petroleum Institute, 2017 (reaffirmed 2023).",
  "doi": "",
  "use": "Herschel-Bulkley annular and pipe hydraulics."
 },
 {
  "cite": "ANSI/ISA-18.2-2016, Management of Alarm Systems for the Process Industries, International Society of Automation, 2016.",
  "doi": "",
  "use": "Alarm priorities, states, acknowledgement, shelving and alarm KPIs."
 }
];
export const MODEL_LIMITS = [
  'One-dimensional, steady-state friction per interval with Herschel-Bulkley rheology; no transient pressure waves (water hammer) in the annulus.',
  'Pipe eccentricity, rotation effects on annular friction and tool-joint losses are approximated, not modelled in detail.',
  'Gas is a single slug-averaged influx with drift-flux slip; no gas dissolution in oil- or synthetic-based mud, so gas behaviour in OBM is pessimistic near surface.',
  'Mud PVT uses an exponential pressure/temperature law with constant coefficients; enter laboratory PVT data for HPHT wells.',
  'The temperature profile is a simple circulating gradient between inlet temperature and geothermal gradient, not a transient heat-transfer model.',
  'The influx management envelope assumes a single gas bubble, constant gas gradient and the planned limits you enter; it does not replace the rig-specific MPD operations matrix.',
  'Kick and loss detection thresholds are training defaults; tune them to the rig instrumentation and noise.',
  'Training scores use simple stated thresholds and are a learning aid, not a competency assessment.',
  'Live mode is advisory: it computes and recommends. Decisions and control actions stay with the MPD supervisor and the rig control system.',
];
