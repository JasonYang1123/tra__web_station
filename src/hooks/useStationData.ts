import { useMemo } from 'react';
import type { Station } from '@/components/StationInput';

// 匯入 tra-station-data JSON 檔案
import stationsById from '@/components/data/tra-station-data/stations.byId.json';
import citiesDict from '@/components/data/tra-station-data/dicts/cities.json';
import linesDict from '@/components/data/tra-station-data/dicts/lines.json';
import regionsDict from '@/components/data/tra-station-data/dicts/regions.json';
import axesDict from '@/components/data/tra-station-data/dicts/axes.json';
import gradesDict from '@/components/data/tra-station-data/dicts/grades.json';

// 匯入所有縣市索引檔案
import keelungIndex from '@/components/data/tra-station-data/index/city/keelung.json';
import taipeiIndex from '@/components/data/tra-station-data/index/city/taipei.json';
import newtaipeiIndex from '@/components/data/tra-station-data/index/city/newtaipei.json';
import taoyuanIndex from '@/components/data/tra-station-data/index/city/taoyuan.json';
import hsinchuCountyIndex from '@/components/data/tra-station-data/index/city/hsinchu-county.json';
import hsinchuCityIndex from '@/components/data/tra-station-data/index/city/hsinchu-city.json';
import miaoliIndex from '@/components/data/tra-station-data/index/city/miaoli.json';
import taichungIndex from '@/components/data/tra-station-data/index/city/taichung.json';
import changhuaIndex from '@/components/data/tra-station-data/index/city/changhua.json';
import nantouIndex from '@/components/data/tra-station-data/index/city/nantou.json';
import yunlinIndex from '@/components/data/tra-station-data/index/city/yunlin.json';
import chiayiCountyIndex from '@/components/data/tra-station-data/index/city/chiayi-county.json';
import chiayiCityIndex from '@/components/data/tra-station-data/index/city/chiayi-city.json';
import tainanIndex from '@/components/data/tra-station-data/index/city/tainan.json';
import kaohsiungIndex from '@/components/data/tra-station-data/index/city/kaohsiung.json';
import pingtungIndex from '@/components/data/tra-station-data/index/city/pingtung.json';
import yilanIndex from '@/components/data/tra-station-data/index/city/yilan.json';
import hualienIndex from '@/components/data/tra-station-data/index/city/hualien.json';
import taitungIndex from '@/components/data/tra-station-data/index/city/taitung.json';

// 建立縣市索引對照表
const cityIndexMap: Record<string, string[]> = {
  'keelung': keelungIndex,
  'taipei': taipeiIndex,
  'newtaipei': newtaipeiIndex,
  'taoyuan': taoyuanIndex,
  'hsinchu-county': hsinchuCountyIndex,
  'hsinchu-city': hsinchuCityIndex,
  'miaoli': miaoliIndex,
  'taichung': taichungIndex,
  'changhua': changhuaIndex,
  'nantou': nantouIndex,
  'yunlin': yunlinIndex,
  'chiayi-county': chiayiCountyIndex,
  'chiayi-city': chiayiCityIndex,
  'tainan': tainanIndex,
  'kaohsiung': kaohsiungIndex,
  'pingtung': pingtungIndex,
  'yilan': yilanIndex,
  'hualien': hualienIndex,
  'taitung': taitungIndex
};

/**
 * 支線車站 ID 對照表
 * 因 tra-station-data 的 branchLineIds 欄位尚未補齊，暫時手動維護
 * 
 * 資料來源：根據台鐵官網支線車站代碼建立
 */
const branchLineStationIds: Record<string, string[]> = {
  '平溪線': ['7330', '7331', '7332', '7333', '7334', '7335', '7336'],
  '深澳線': ['7362', '7361'],
  '六家線': ['1193', '1194'],
  '內灣線': ['1201', '1202', '1203', '1204', '1205', '1206', '1207', '1208'],
  '集集線': ['3431', '3432', '3433', '3434', '3435', '3436'],
  '沙崙線': ['4271', '4272']
};

/**
 * 載入並轉換 tra-station-data 為 StationInput 可用的格式
 * 
 * @returns {Object} 包含 CITY_STATIONS 和 BRANCH_STATIONS 的物件
 */
export function useStationData() {
  const CITY_STATIONS = useMemo(() => {
    const result: Record<string, Station[]> = {};

    // 依照 order 排序縣市
    const sortedCities = Object.entries(citiesDict).
    filter(([cityId]) => cityId !== 'unknown') // 排除未知縣市
    .sort(([, a], [, b]) => a.order - b.order);

    // 轉換每個縣市的車站資料
    for (const [cityId, cityInfo] of sortedCities) {
      const stationIds = cityIndexMap[cityId] || [];

      const stations: Station[] = stationIds.
      map((id) => {
        const station = stationsById[id as keyof typeof stationsById];
        if (!station) return null;

        return {
          code: station.code,
          name: station.name,
          label: station.label,
          city: cityInfo.name,
          // 額外保留經緯度資訊供未來使用
          lat: station.lat,
          lng: station.lng
        } as Station & {lat: number;lng: number;};
      }).
      filter((station): station is Station & {lat: number;lng: number;} => station !== null);

      if (stations.length > 0) {
        result[cityInfo.name] = stations;
      }
    }

    return result;
  }, []);

  const BRANCH_STATIONS = useMemo(() => {
    const result: Record<string, Station[]> = {};

    // 轉換每條支線的車站資料
    for (const [branchName, stationIds] of Object.entries(branchLineStationIds)) {
      const stations: Station[] = stationIds.
      map((id) => {
        const station = stationsById[id as keyof typeof stationsById];
        if (!station) return null;

        return {
          code: station.code,
          name: station.name,
          label: station.label,
          city: citiesDict[station.cityId as keyof typeof citiesDict]?.name || '未知縣市',
          lat: station.lat,
          lng: station.lng
        } as Station & {lat: number;lng: number;};
      }).
      filter((station): station is Station & {lat: number;lng: number;} => station !== null);

      if (stations.length > 0) {
        result[branchName] = stations;
      }
    }

    return result;
  }, []);

  // 主線分類 (kind: "main" 的路線)
  const MAINLINE_STATIONS = useMemo(() => {
    const result: Record<string, Station[]> = {};

    // 取得所有主線
    const mainLines = Object.entries(linesDict).
    filter(([, line]) => line.kind === 'main').
    sort(([, a], [, b]) => a.order - b.order);

    // 依 axisId 分組所有車站
    for (const [lineId, lineInfo] of mainLines) {
      const stations: Station[] = [];

      // 遍歷所有車站，依 axisId 分類（因 mainLineIds 為空）
      for (const station of Object.values(stationsById)) {
        // 主線的判斷：東線路線在東線，西線路線在西線
        if (station.axisId === lineInfo.axisId) {
          stations.push({
            code: station.code,
            name: station.name,
            label: station.label,
            city: citiesDict[station.cityId as keyof typeof citiesDict]?.name || '未知縣市',
            lat: station.lat,
            lng: station.lng
          } as Station & {lat: number;lng: number;});
        }
      }

      if (stations.length > 0) {
        result[lineInfo.name] = stations;
      }
    }

    return result;
  }, []);

  // 分區分類
  const REGION_STATIONS = useMemo(() => {
    const result: Record<string, Station[]> = {};

    const sortedRegions = Object.entries(regionsDict).
    sort(([, a], [, b]) => a.order - b.order);

    for (const [regionId, regionInfo] of sortedRegions) {
      const stations: Station[] = [];

      for (const station of Object.values(stationsById)) {
        if (station.regionId === regionId) {
          stations.push({
            code: station.code,
            name: station.name,
            label: station.label,
            city: citiesDict[station.cityId as keyof typeof citiesDict]?.name || '未知縣市',
            lat: station.lat,
            lng: station.lng
          } as Station & {lat: number;lng: number;});
        }
      }

      if (stations.length > 0) {
        result[regionInfo.name] = stations;
      }
    }

    return result;
  }, []);

  // 等級分類
  const GRADE_STATIONS = useMemo(() => {
    const result: Record<string, Station[]> = {};

    const sortedGrades = Object.entries(gradesDict).
    sort(([, a], [, b]) => a.order - b.order);

    for (const [gradeId, gradeInfo] of sortedGrades) {
      const stations: Station[] = [];

      for (const station of Object.values(stationsById)) {
        if (station.gradeId === gradeId) {
          stations.push({
            code: station.code,
            name: station.name,
            label: station.label,
            city: citiesDict[station.cityId as keyof typeof citiesDict]?.name || '未知縣市',
            lat: station.lat,
            lng: station.lng
          } as Station & {lat: number;lng: number;});
        }
      }

      if (stations.length > 0) {
        result[gradeInfo.name] = stations;
      }
    }

    return result;
  }, []);

  // 東西線分類
  const AXIS_STATIONS = useMemo(() => {
    const result: Record<string, Station[]> = {};

    const sortedAxes = Object.entries(axesDict).
    sort(([, a], [, b]) => a.order - b.order);

    for (const [axisId, axisInfo] of sortedAxes) {
      const stations: Station[] = [];

      for (const station of Object.values(stationsById)) {
        if (station.axisId === axisId) {
          stations.push({
            code: station.code,
            name: station.name,
            label: station.label,
            city: citiesDict[station.cityId as keyof typeof citiesDict]?.name || '未知縣市',
            lat: station.lat,
            lng: station.lng
          } as Station & {lat: number;lng: number;});
        }
      }

      if (stations.length > 0) {
        result[axisInfo.name] = stations;
      }
    }

    return result;
  }, []);

  return {
    CITY_STATIONS,
    BRANCH_STATIONS,
    MAINLINE_STATIONS,
    REGION_STATIONS,
    GRADE_STATIONS,
    AXIS_STATIONS
  };
}