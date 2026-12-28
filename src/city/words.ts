import type {CityLanguage} from './language';

const en={
  name:'Carpan City',
  title:'Carpan City — The Arc network, live as a city',
  tagline:'The Arc network, live as a city',
  every:'Every vehicle is a real Arc transaction',
  independent:'An independent project by Carpan. Not an official Arc or Circle product.',
};
export type CityWords=Record<keyof typeof en,string>;
const tr:CityWords={
  name:'Carpan City',
  title:'Carpan City — Arc ağı, canlı bir şehir olarak',
  tagline:'Arc ağı, canlı bir şehir olarak',
  every:'Her araç gerçek bir Arc işlemi',
  independent:"Çarpan'ın bağımsız projesidir. Arc ya da Circle'ın resmi ürünü değildir.",
};
export const words=(language:CityLanguage):CityWords=>language==='tr'?tr:en;
