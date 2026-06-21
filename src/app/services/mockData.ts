// 실제 스케줄 데이터가 없을 때 AIOptimization 차트 폴백용 Mock

export interface PowerSchedule {
  time: string;
  charging: number;
  discharging: number;
  gridImport: number;
  solarGeneration: number;
}

// AI 스케줄 미수신 시 차트 표시용 24시간 시뮬레이션 데이터
export const generatePowerSchedule = (): PowerSchedule[] => {
  const schedule: PowerSchedule[] = [];
  for (let hour = 0; hour < 24; hour++) {
    const time = `${hour.toString().padStart(2, '0')}:00`;
    const isMorning = hour >= 6 && hour < 12;
    const isAfternoon = hour >= 12 && hour < 18;
    const isPeak = hour >= 10 && hour < 14;

    schedule.push({
      time,
      charging: isPeak ? 0 : 50 + Math.random() * 100,
      discharging: isPeak ? 80 + Math.random() * 120 : 0,
      gridImport: isPeak ? 20 + Math.random() * 40 : 100 + Math.random() * 150,
      solarGeneration: (isMorning || isAfternoon) ? 30 + Math.random() * 70 : 0,
    });
  }
  return schedule;
};
