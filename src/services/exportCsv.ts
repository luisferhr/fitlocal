import { repositories } from '../repositories';

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadTextFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function buildCsv(headers: string[], rows: Array<Array<unknown>>): string {
  // Include UTF-8 BOM so Microsoft Excel opens Spanish accents cleanly
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  return `\uFEFF${lines.join('\r\n')}`;
}

export async function exportMealsCsv(): Promise<number> {
  const entries = await repositories.meals.getEntriesByRange('0000-01-01', '9999-12-31');
  const csv = buildCsv(
    [
      'Fecha',
      'Bloque',
      'Alimento',
      'Gramos',
      'Estado',
      'Sin_Aceite',
      'Kcal',
      'Proteina_g',
      'Carbos_g',
      'Grasas_g',
      'Fuente',
    ],
    entries.map((e) => [
      e.date,
      e.blockLabel,
      e.name,
      e.grams,
      e.state,
      e.oilFree ? 'Si' : 'No',
      e.kcal,
      e.proteinG,
      e.carbsG,
      e.fatG,
      e.source,
    ]),
  );
  const today = new Date().toISOString().slice(0, 10);
  downloadTextFile(`fitlocal-comidas-${today}.csv`, csv, 'text/csv;charset=utf-8');
  return entries.length;
}

export async function exportWorkoutsCsv(): Promise<number> {
  const [sets, cardio] = await Promise.all([
    repositories.workouts.getSetsByRange('0000-01-01', '9999-12-31'),
    repositories.cardio.getByRange('0000-01-01', '9999-12-31'),
  ]);

  const rows: Array<Array<unknown>> = [
    ...sets.map((s) => [
      s.date,
      'Fuerza',
      s.exerciseName,
      s.muscleGroup,
      s.setNumber,
      s.weightKg,
      s.reps,
      s.rir ?? '',
      s.estimated1RM,
      s.isWeightPR || s.is1RMPR ? 'PR' : '',
      '',
      '',
    ]),
    ...cardio.map((c) => [
      c.date,
      `Cardio (${c.type})`,
      c.title,
      c.intensity,
      c.metrics.sets ?? '',
      c.metrics.weightKg ?? '',
      c.metrics.reps ?? c.metrics.laps ?? c.metrics.floors ?? '',
      '',
      '',
      '',
      c.durationMin,
      c.kcalOverride ?? c.estimatedKcal,
    ]),
  ];

  const csv = buildCsv(
    [
      'Fecha',
      'Tipo',
      'Ejercicio_Actividad',
      'Grupo_Intensidad',
      'Serie',
      'Peso_kg',
      'Reps_Vueltas_Pisos',
      'RIR',
      '1RM_Est_kg',
      'Record',
      'Duracion_min',
      'Kcal',
    ],
    rows,
  );
  const today = new Date().toISOString().slice(0, 10);
  downloadTextFile(`fitlocal-entrenamientos-${today}.csv`, csv, 'text/csv;charset=utf-8');
  return rows.length;
}

export async function exportMeasurementsCsv(): Promise<number> {
  const list = await repositories.measurements.getAll();
  const csv = buildCsv(
    [
      'Fecha',
      'Peso_kg',
      'Grasa_pct',
      'Cintura_cm',
      'Biceps_cm',
      'Altura_cm',
      'IMC',
      'Masa_Muscular_kg',
      'Musculo_Esqueletico_kg',
      'Agua_pct',
      'Grasa_Visceral',
      'Masa_Osea_kg',
      'BMR_Bascula_kcal',
      'Peso_Sin_Grasa_kg',
      'Puntuacion',
      'Notas',
    ],
    list.map((m) => [
      m.date,
      m.weightKg,
      m.bodyFatPct ?? '',
      m.waistCm ?? '',
      m.bicepsCm ?? '',
      m.heightCm ?? '',
      m.bmi ?? '',
      m.muscleMassKg ?? '',
      m.skeletalMuscleKg ?? '',
      m.bodyWaterPct ?? '',
      m.visceralFat ?? '',
      m.boneMassKg ?? '',
      m.scaleBmrKcal ?? '',
      m.fatFreeMassKg ?? '',
      m.bodyScore ?? '',
      m.notes ?? '',
    ]),
  );
  const today = new Date().toISOString().slice(0, 10);
  downloadTextFile(`fitlocal-medidas-${today}.csv`, csv, 'text/csv;charset=utf-8');
  return list.length;
}

export function downloadJsonBackup(filename: string, data: unknown): void {
  downloadTextFile(filename, JSON.stringify(data, null, 2), 'application/json;charset=utf-8');
}
