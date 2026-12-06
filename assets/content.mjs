export const name = { en: "Jianan Fu", zh: "傅迦南" };
export const profiles = [
  ["GitHub", "https://github.com/SparklingPumpkin"],
  ["LinkedIn", "https://www.linkedin.com/in/%E8%BF%A6%E5%8D%97-%E5%82%85-21aa33452/"],
];

export const ui = {
  tagline: { en: "3D vision & world models", zh: "三维视觉与世界模型" },
  skip: { en: "Skip to content", zh: "跳转到正文" },
  profiles: { en: "Profiles", zh: "个人主页链接" },
  language: { en: "Language", zh: "语言" },
  toEnglish: { en: "English", zh: "切换至英文" },
  toChinese: { en: "Switch to Chinese", zh: "中文" },
  world: { en: "Distill the World", zh: "蒸馏 世界" },
  rotateEarth: { en: "Rotate Earth with the arrow keys", zh: "用方向键旋转地球" },
  homeHint: { en: "Drag Earth · Select a galaxy to explore", zh: "拖动地球 · 选择星系展开探索" },
  shortHint: { en: "Drag Earth · Tap a galaxy", zh: "拖动地球 · 轻触星系" },
  portfolio: { en: "Celestial atlas / Portfolio", zh: "星图 / 个人作品集" },
  sectors: { en: "Portfolio sectors", zh: "作品集星系" },
  homeSummary: { en: "A spatial index of work, study & other curiosities.", zh: "把研究、求学与生活里的好奇心，绘成一张星图。" },
  homeDescription: { en: "Jianan Fu studies how machines understand and simulate 3D scenes.", zh: "傅迦南的个人作品集，关注机器如何理解与仿真三维场景。" },
  universe: { en: "Universe", zh: "宇宙" },
  overview: { en: "Universe overview", zh: "宇宙总览" },
  earth: { en: "Earth", zh: "地球" },
  returnEarth: { en: "Return to Earth", zh: "返回地球" },
  starMap: { en: "Star map", zh: "星图" },
  credits: { en: "Globe credits", zh: "地球数据来源" },
  creditsBefore: { en: "The globe samples public-domain ", zh: "地球陆地轮廓取自公有领域数据：" },
  creditsLink: { en: "Natural Earth land boundaries", zh: "Natural Earth 陆地边界" },
  creditsAfter: { en: ".", zh: "。" },
  creditsReturn: { en: "Return to the portfolio", zh: "返回作品集" },
  introSkip: { en: "Skip intro", zh: "跳过开场" },
  pause: { en: "Pause rotation", zh: "暂停自转" },
  resume: { en: "Resume rotation", zh: "恢复自转" },
  motionOff: { en: "Rotation disabled by reduced motion", zh: "已按减少动态效果偏好关闭自转" },
  stepBody: { en: "← / → Change body   ·   Esc to return", zh: "← / → 切换天体 · Esc 返回" },
  swipeBody: { en: "Swipe sky to change body", zh: "在星空上左右滑动，切换天体" },
  swipeGalaxy: { en: "Swipe sky to change galaxy", zh: "在星空上左右滑动，切换星系" },
  back: { en: "Esc to return", zh: "Esc 返回" },
  galaxy: { en: "Galaxy", zh: "星系" },
  bodies: { en: "3 bodies", zh: "3 颗天体" },
  contents: { en: "Field notes", zh: "详情" },
  project: { en: "Project page", zh: "项目主页" },
  watchOverview: { en: "Watch overview", zh: "观看概览视频" },
  playOverview: { en: "Play the MSR-3D overview video", zh: "播放 MSR-3D 概览视频" },
  accepted: { en: "Accepted", zh: "已录用" },
  underReview: { en: "Under review", zh: "投递中" },
};

export const sectors = [
  {
    id: "research", number: "01",
    name: { en: "Research", zh: "科研" },
    field: { en: "Publications", zh: "研究论文" },
    coordinates: { en: "RA 07h 42m  /  DEC −16°", zh: "赤经 07h 42m / 赤纬 −16°" },
    summary: { en: "3D vision / simulation", zh: "三维视觉与仿真" },
    description: { en: "Jianan Fu’s research: MSR-3D, and two submitted papers on 3D graphics and driving simulation.", zh: "傅迦南的科研工作：MSR-3D，以及两篇已投稿的三维图形与驾驶仿真研究。" },
    bodies: [
      {
        id: "msr-3d",
        name: { en: "MSR-3D", zh: "MSR-3D" },
        type: { en: "Primary", zh: "代表论文" },
        meta: { en: "First author", zh: "第一作者" },
        venue: { name: "NeurIPS", year: "2026", status: "accepted" },
        cards: [
          {
            title: { en: "Find any object in a digital 3D world", zh: "在数字三维世界中找到任意物体" },
            text: { en: "Type “the orange cat”, for example, and MSR-3D locates it in the 3D scene, so you can see where it is from any viewpoint. The object can then be edited.", zh: "例如，输入「橘猫」，MSR-3D 会在三维场景中定位它；换任意视角，也能看到它在哪里。我们还可以对这个物体执行编辑操作。" },
          },
          {
            title: { en: "Compact instance semantics", zh: "紧凑的实例语义表示" },
            text: { en: "Rich multi-view information about each 3D instance is extracted from 2D images; clustering keeps a small set of the most informative features, forming a new semantic representation of the instance. This representation is MSR-3D.", zh: "使用 2D 图像提取 3D 实例丰富的多视角信息，以聚类方式保留少量有价值的特征，整理成 3D 实例的新语义表征。该表征即 MSR-3D。" },
          },
          {
            title: { en: "Aligning text with instances", zh: "文本与实例的对齐" },
            text: { en: "A small pretrained network aligns 3D instance representations with text features and transfers to unseen datasets and scenes.", zh: "设计小型预训练网络，用于对齐 3D 实例表征与文本特征，可迁移到未见过的数据集和场景。" },
          },
        ],
        links: [
          { label: { en: "Project page", zh: "项目主页" }, url: "https://sparklingpumpkin.github.io/MSR-3D/" },
        ],
      },
      {
        id: "surface",
        name: { en: "Texture Enhancement for 3D Reconstruction", zh: "3D 重建纹理增强" },
        short: { en: "Texture Enhancement", zh: "纹理增强" },
        type: { en: "Surface", zh: "图形学" },
        meta: { en: "Second author", zh: "第二作者" },
        venue: { name: "AAAI", year: "2027", status: "accepted" },
        cards: [
          {
            title: { en: "The rendering problem", zh: "渲染难点" },
            text: { en: "How can a 3D surface retain fine visual details from a new angle? Interpolating vertex attributes can miss fine textures inside a mesh triangle.", zh: "换个角度观察时，三维表面如何保留细节？仅在顶点间插值，常常难以呈现三角面内部的细纹理。" },
          },
          {
            title: { en: "Preserve the mesh", zh: "保留网格拓扑" },
            text: { en: "The work retains the connected mesh and augments mesh splatting with an implicit representation for fine appearance detail.", zh: "研究保留连通网格的拓扑结构，在网格泼溅渲染中引入隐式表示，补偿高频外观细节。" },
          },
        ],
      },
      {
        id: "simulation",
        name: { en: "Reconstructing Scenes for Driving Simulation", zh: "面向驾驶仿真的场景重建" },
        short: { en: "Feed-forward 4DGS & Driving Sim", zh: "前馈 4DGS 与驾驶仿真" },
        type: { en: "Simulation", zh: "仿真" },
        meta: { en: "Submitted to CVPR 2027", zh: "已投稿 CVPR 2027" },
        venue: { name: "CVPR", year: "2027", status: "submitted" },
        cards: [
          {
            title: { en: "Feed-forward 4DGS reconstruction", zh: "4DGS 前馈重建" },
            text: { en: "Driving simulators need reconstructions of moving road scenes. This work explores a feed-forward alternative to optimizing each scene from scratch.", zh: "驾驶仿真需要重建不断变化的道路场景。这项工作探索用前馈推理替代逐场景的迭代优化。" },
          },
          {
            title: { en: "Fuse views in 4D", zh: "融合多视角的四维重建" },
            text: { en: "The pipeline uses LiDAR depth anchors and combines evidence across camera views before predicting a time-varying scene with Gaussian splatting.", zh: "流程以 LiDAR 深度为锚点，融合多路相机的观测，再用高斯泼溅表示随时间变化的场景。" },
          },
        ],
      },
    ],
  },
  {
    id: "trajectory", number: "02",
    name: { en: "Trajectory", zh: "成长轨迹" },
    field: { en: "Education & experience", zh: "求学与实习" },
    coordinates: { en: "RA 14h 08m  /  DEC +28°", zh: "赤经 14h 08m / 赤纬 +28°" },
    summary: { en: "2020—2027", zh: "2020—2027" },
    description: { en: "Jianan Fu’s education at Zhejiang University of Technology and Shanghai University, and internship at 51WORLD.", zh: "傅迦南在浙江工业大学、上海大学的求学经历，以及在 51WORLD 的实习工作。" },
    bodies: [
      {
        id: "zjut",
        name: { en: "Zhejiang University of Technology", zh: "浙江工业大学" },
        short: { en: "Zhejiang Tech", zh: "浙江工业大学" },
        type: { en: "Education", zh: "本科" },
        period: { start: "2020-09", end: "2024-06", status: { en: "Completed", zh: "已毕业" } },
        cards: [
          {
            title: { en: "Degree & team", zh: "专业与团队" },
            text: { en: "Bachelor's in Mathematics and Applied Mathematics. Captained a team in the Interdisciplinary Contest in Modeling.", zh: "本科就读于数学与应用数学专业，曾担任美国大学生交叉学科建模竞赛队长。" },
          },
          {
            title: { en: "Olympic host modeling", zh: "奥运举办地建模" },
            text: { en: "Used synthetic control and entropy weighting to study the effects of hosting the Olympics and propose a model to lower the burden on hosts.", zh: "用合成控制法和熵权法分析举办奥运会的影响，并提出可减轻举办地负担的模型。" },
          },
          {
            title: { en: "Results & leadership", zh: "竞赛与校园经历" },
            text: { en: "Earned first prize in the modeling contest. Also led a university student association for admissions outreach.", zh: "获得建模竞赛一等奖，也曾带领校内学生社团参与招生宣传。" },
          },
        ],
      },
      {
        id: "shu",
        name: { en: "Shanghai University", zh: "上海大学" },
        type: { en: "Education", zh: "硕士" },
        period: { start: "2024-09", end: "2027-06", status: { en: "Expected", zh: "预计毕业" } },
        cards: [
          {
            title: { en: "Degree & lab", zh: "专业与实验室" },
            text: { en: "Master's in Artificial Intelligence. Researches 3D scene understanding in a key laboratory at Shanghai University.", zh: "在上海大学攻读人工智能硕士，在重点实验室研究三维场景理解。" },
          },
          {
            title: { en: "MSR-3D", zh: "MSR-3D" },
            text: { en: "First author of MSR-3D (NeurIPS 2026). Combined 2D and 3D semantic evidence so a text query can locate objects in a 3D scene.", zh: "MSR-3D（NeurIPS 2026）第一作者。融合二维与三维语义线索，让文字查询能在三维场景中定位物体。" },
          },
          {
            title: { en: "Methods & projects", zh: "方法与项目" },
            text: { en: "Works with 3D Gaussian splatting and instance segmentation. Co-authored research (AAAI 2027) on preserving fine textures in mesh-based novel-view rendering.", zh: "研究涉及三维高斯泼溅与实例分割，也参与了用网格渲染新视角时保留细纹理的工作（AAAI 2027）。" },
          },
        ],
      },
      {
        id: "51world",
        name: { en: "51WORLD", zh: "51WORLD" },
        type: { en: "Internship", zh: "实习" },
        period: { start: "2026-06", end: "2026-09" },
        cards: [
          {
            title: { en: "Role & team", zh: "岗位与团队" },
            text: { en: "Algorithm intern on the Simulation team. Worked on dynamic scene reconstruction and vehicle relighting for SimOne, 51WORLD's driving simulator.", zh: "在 51WORLD 仿真团队担任算法实习生，为驾驶仿真平台 SimOne 开发动态场景重建与车辆重光照功能。" },
          },
          {
            title: { en: "4D reconstruction", zh: "四维重建" },
            text: { en: "Used LiDAR depth anchors and fused evidence across views in a feed-forward 4D Gaussian splatting pipeline, reducing scene reconstruction from hours to minutes.", zh: "在前馈式四维高斯泼溅流程中引入 LiDAR 深度锚点与多视角信息融合，把场景重建耗时从小时级缩短到分钟级。" },
          },
          {
            title: { en: "Adaptive relighting", zh: "自适应重光照" },
            text: { en: "Used physically based rendering and 2D Gaussian splatting to help vehicle assets adapt to different light and weather conditions.", zh: "结合基于物理的渲染与二维高斯泼溅，让车辆资产适应不同光照与天气条件。" },
          },
        ],
      },
    ],
  },
  {
    id: "beyond-research", number: "03",
    name: { en: "Beyond Research", zh: "科研之外" },
    field: { en: "Creative interests", zh: "创作爱好" },
    coordinates: { en: "RA 21h 36m  /  DEC −31°", zh: "赤经 21h 36m / 赤纬 −31°" },
    summary: { en: "Coming soon", zh: "敬请期待" },
    description: { en: "Music, painting and photography — three creative interests beyond Jianan Fu’s research.", zh: "音乐、绘画与摄影：傅迦南在科研之外的三项爱好。" },
    bodies: [
      {
        id: "music", name: { en: "Music", zh: "音乐" }, type: { en: "Sound", zh: "声音" },
        cards: [{
          title: { en: "Coming soon", zh: "敬请期待" },
          text: { en: "A space for music. Nothing has been published here yet.", zh: "这里留给音乐，暂未发布内容。" },
        }],
      },
      {
        id: "painting", name: { en: "Painting", zh: "绘画" }, type: { en: "Color", zh: "色彩" },
        cards: [{
          title: { en: "Coming soon", zh: "敬请期待" },
          text: { en: "A space for paintings. Nothing has been published here yet.", zh: "这里留给绘画，暂未发布内容。" },
        }],
      },
      {
        id: "photography", name: { en: "Photography", zh: "摄影" }, type: { en: "Light", zh: "光影" },
        cards: [{
          title: { en: "The darkroom wall", zh: "暗房画廊墙" },
          text: { en: "Each album hangs as a stack of matted prints under its own spotlight. Open one to watch the prints lay out and develop on the wall.", zh: "每本相册是一叠装裱的照片，悬在各自的聚光灯下。打开相册，照片会飞到墙上并逐渐显影。" },
        }],
        links: [
          { label: { en: "Enter the darkroom", zh: "走进暗房" }, url: "/photography/" },
        ],
      },
    ],
  },
  {
    id: "agent-lab", number: "04",
    name: { en: "Agent Lab", zh: "智能体实验室" },
    field: { en: "LLMs & agents", zh: "大模型与智能体" },
    coordinates: { en: "RA 03h 24m  /  DEC +36°", zh: "赤经 03h 24m / 赤纬 +36°" },
    summary: { en: "Skills / workflows / notes", zh: "技能、工作流与笔记" },
    description: { en: "A space for reusable agent skills, multi-agent experiments, and notes on large language models and world models.", zh: "这里将收录可复用的智能体技能、多智能体实验，以及大语言模型与世界模型的学习笔记。" },
    bodies: [
      {
        id: "skill-hub", name: { en: "Skill Hub", zh: "技能库" }, type: { en: "Skills", zh: "技能" },
        cards: [{
          title: { en: "Coming soon", zh: "敬请期待" },
          text: { en: "This space is for reusable skills, tools, and prompts for agents built with large language models. Nothing has been published here yet.", zh: "这里将收录适用于大语言模型智能体的可复用技能、工具和提示词，暂未发布内容。" },
        }],
      },
      {
        id: "agent-workflows", name: { en: "Agent Workflows", zh: "智能体工作流" }, type: { en: "Orchestration", zh: "编排" },
        cards: [{
          title: { en: "Coming soon", zh: "敬请期待" },
          text: { en: "A place for experiments in multi-agent orchestration and automation: how agents divide work, hand it off, and bring the results together.", zh: "这里将记录多智能体编排与自动化实验，探索智能体如何分工、交接任务并汇总结果。" },
        }],
      },
      {
        id: "model-notes", name: { en: "Model Notes", zh: "模型笔记" }, type: { en: "Reading", zh: "阅读" },
        cards: [{
          title: { en: "Coming soon", zh: "敬请期待" },
          text: { en: "Reading notes on large language models and world models will go here, along with questions worth revisiting.", zh: "这里将整理关于大语言模型和世界模型的阅读笔记，以及值得继续追问的问题。" },
        }],
      },
    ],
  },
];

export function destination(sector, body, lang) {
  const search = new URLSearchParams();
  if (body) search.set("focus", body.id);
  if (lang) search.set("lang", lang);
  return `${sector ? `/${sector.id}/` : "/"}${search.size ? `?${search}` : ""}`;
}

export const bodyNumber = (sector, index) => `${sector.number}.0${index + 1}`;

export function pageMetadata(lang, sector, body) {
  return {
    title: (body ? body.pageTitle : sector ? sector.pageTitle : ui.pageTitle)?.[lang] ||
      `${(body?.name ?? sector?.name ?? ui.world)[lang]} — ${name[lang]}`,
    description: body?.description?.[lang] || body?.cards[0]?.text[lang] || (sector?.description ?? ui.homeDescription)[lang],
  };
}

export function pageCopy(lang) {
  const copy = Object.fromEntries(Object.entries({ ...ui, name }).map(([key, text]) => [key, text[lang]]));
  const monthFormat = new Intl.DateTimeFormat(lang === "zh" ? "zh-CN" : "en", { month: "short", year: "numeric", timeZone: "UTC" });
  const month = date => monthFormat.format(new Date(`${date}-01T00:00:00Z`));
  for (const sector of sectors) {
    const sectorKey = sector.id;
    copy[`${sectorKey}.name`] = sector.name[lang];
    copy[`${sectorKey}.field`] = sector.field[lang];
    copy[`${sectorKey}.summary`] = sector.summary[lang];
    copy[`${sectorKey}.list`] = sector.listLabel?.[lang] ||
      (lang === "zh" ? `${sector.name.zh}星系的天体` : `${sector.name.en} bodies`);
    sector.bodies.forEach(body => {
      const { id, period, venue } = body;
      copy[`${id}.name`] = body.name[lang];
      copy[`${id}.short`] = (body.short ?? body.name)[lang];
      copy[`${id}.type`] = body.type[lang];
      if (body.meta) copy[`${id}.meta`] = body.meta[lang];
      if (venue) {
        copy[`${id}.venue.name`] = venue.name;
        copy[`${id}.venue.year`] = venue.year;
        copy[`${id}.venue.status`] = (venue.status === "submitted" ? ui.underReview : ui.accepted)[lang];
      }
      if (period) {
        copy[`${id}.start`] = month(period.start);
        copy[`${id}.end`] = month(period.end);
        if (period.status) copy[`${id}.status`] = period.status[lang];
      }
      body.cards.forEach((card, i) => {
        copy[`${id}.${i}.title`] = card.title[lang];
        copy[`${id}.${i}.text`] = card.text[lang];
      });
      body.links?.forEach(({ label }, i) => {
        copy[`${id}.links.${i}`] = label[lang] || label[lang === "en" ? "zh" : "en"];
      });
    });
  }
  return copy;
}
