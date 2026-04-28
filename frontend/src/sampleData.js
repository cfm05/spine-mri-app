export const SAMPLE_DATA = {
  findings: [
    {
      level: "L1-L2",
      pfirrmann_grade: 2,
      stenosis_severity: "normal",
      confidence_score: 0.91,
      raw: { Pfirrmann: 2.0, CentralCanalStenosis: 1.1, Herniation: 0.0 },
    },
    {
      level: "L2-L3",
      pfirrmann_grade: 2,
      stenosis_severity: "normal",
      confidence_score: 0.90,
      raw: { Pfirrmann: 2.0, CentralCanalStenosis: 1.3, Herniation: 0.0 },
    },
    {
      level: "L3-L4",
      pfirrmann_grade: 3,
      stenosis_severity: "mild",
      confidence_score: 0.82,
      raw: { Pfirrmann: 3.1, CentralCanalStenosis: 2.0, Herniation: 0.1 },
    },
    {
      level: "L4-L5",
      pfirrmann_grade: 4,
      stenosis_severity: "moderate",
      confidence_score: 0.85,
      raw: { Pfirrmann: 4.2, CentralCanalStenosis: 3.1, Herniation: 1.0 },
    },
    {
      level: "L5-S1",
      pfirrmann_grade: 5,
      stenosis_severity: "severe",
      confidence_score: 0.88,
      raw: { Pfirrmann: 5.0, CentralCanalStenosis: 3.9, Herniation: 1.0 },
    },
  ],
  seg_path: null,
};
