export const name = "Jianan Fu";
export const tagline = "3D vision & simulation";
export const profiles = [
  ["GitHub", "https://github.com/SparklingPumpkin"],
  ["LinkedIn", "https://www.linkedin.com/in/%E8%BF%A6%E5%8D%97-%E5%82%85-21aa33452/"],
];

export const sectors = [
  {
    id: "research", number: "01", name: "Research", field: "Publications",
    coordinates: "RA 07h 42m  /  DEC −16°",
    summary: "3D vision / simulation",
    description: "Jianan Fu’s research: MSR-3D, and two submitted papers on 3D graphics and driving simulation.",
    bodies: [
      { id: "msr-3d", name: "MSR-3D", type: "Primary",
        meta: "First author · NeurIPS 2026",
        paragraphs: ["Type “the orange cat” and MSR-3D finds it in a 3D scene, so you can see where it is as you change viewpoints."],
        link: "https://sparklingpumpkin.github.io/MSR-3D/" },
      { id: "surface", name: "Surface Detail in 3D Graphics", short: "Surface Detail", type: "Surface",
        meta: "Submitted to AAAI",
        paragraphs: ["How can a 3D surface retain fine visual details when viewed from a new angle? This work explores that question for mesh-based scenes."],
        extra: "Study focus: visual detail across viewpoints in mesh-based scenes." },
      { id: "simulation", name: "Reconstructing Scenes for Driving Simulation", short: "Driving Simulation", type: "Simulation",
        meta: "Submitted to CVPR 2027",
        paragraphs: ["This work explores how to reconstruct changing road scenes for use in driving simulators."],
        extra: "Study focus: dynamic road-scene reconstruction for simulation." },
    ],
  },
  {
    id: "trajectory", number: "02", name: "Trajectory", field: "Education & experience",
    coordinates: "RA 14h 08m  /  DEC +28°",
    summary: "2020—2027",
    description: "Jianan Fu’s education at Zhejiang University of Technology and Shanghai University, and internship at 51WORLD.",
    bodies: [
      { id: "zjut", name: "Zhejiang University of Technology", short: "Zhejiang Tech", type: "Education" },
      { id: "shu", name: "Shanghai University", type: "Education" },
      { id: "51world", name: "51WORLD", type: "Internship" },
    ],
  },
  {
    id: "beyond-research", number: "03", name: "Beyond Research", field: "Creative interests",
    coordinates: "RA 21h 36m  /  DEC −31°",
    summary: "Coming soon",
    description: "Music, painting and photography — three creative interests beyond Jianan Fu’s research.",
    bodies: [
      { id: "music", name: "Music", type: "Sound", meta: "音乐", language: "zh", paragraphs: ["Coming soon."] },
      { id: "painting", name: "Painting", type: "Color", meta: "绘画", language: "zh", paragraphs: ["Coming soon."] },
      { id: "photography", name: "Photography", type: "Light", meta: "摄影", language: "zh", paragraphs: ["Coming soon."] },
    ],
  },
];

export const destination = (sector, body) => sector ? `/${sector.id}/${body ? `?focus=${body.id}` : ""}` : "/";
