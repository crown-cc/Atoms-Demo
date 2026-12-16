/** Reuse the same local asset that Next serves as the site's favicon. */
export function FormaMark({size=26}:{size?:number}){
 return <img className="formaMark" src="/icon.svg" width={size} height={size} alt="" aria-hidden="true"/>;
}
