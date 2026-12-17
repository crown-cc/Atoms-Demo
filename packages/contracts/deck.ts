export type DeckTheme="business"|"dark"|"editorial"|"minimal"|"creative"|"academic";
export type DeckSlide={
 layout:"cover"|"bullets"|"columns"|"cards"|"timeline"|"chart"|"table"|"image-text"|"closing";
 title:string;subtitle?:string;items?:{title:string;text:string}[];
 imageId?:string;imageAlt?:string;
 chart?:{labels:string[];values:number[];unit?:string};
 table?:{headers:string[];rows:string[][]};
 sourceIds?:string[];
};
export type DeckSpec={title:string;theme:DeckTheme;slides:DeckSlide[]};
