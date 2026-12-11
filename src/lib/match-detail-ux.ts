export function waitlistCapacityLabel(confirmed: number, waiting: number, target: number): string {
  const vacancies = Math.max(target - confirmed, 0);
  if (vacancies === 0) return "plantel completo; espera como respaldo";
  if (waiting === 0) return `faltan ${vacancies} para el objetivo de ${target}`;
  const remaining = Math.max(vacancies - waiting, 0);
  return remaining > 0
    ? `si se incluyen los ${waiting} en espera, aún faltan ${remaining} para el objetivo de ${target}`
    : `hay suficientes en espera para alcanzar el objetivo de ${target} si se incluyen`;
}
