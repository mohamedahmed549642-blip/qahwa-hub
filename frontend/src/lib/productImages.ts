/**
 * Standard product photos shipped with the app (served from /images/products).
 * Users pick one of these in the product form, or paste a custom image URL.
 */
export interface StandardProductImage {
  url: string;
  /** i18n key for the display name (under the `products.` namespace). */
  labelKey: string;
}

export const STANDARD_PRODUCT_IMAGES: StandardProductImage[] = [
  { url: '/images/products/coffee.svg', labelKey: 'imgCoffee' },
  { url: '/images/products/tea.svg', labelKey: 'imgTea' },
  { url: '/images/products/iced-drink.svg', labelKey: 'imgIced' },
  { url: '/images/products/soft-drink.svg', labelKey: 'imgSoftDrink' },
  { url: '/images/products/water.svg', labelKey: 'imgWater' },
  { url: '/images/products/juice.svg', labelKey: 'imgJuice' },
  { url: '/images/products/croissant.svg', labelKey: 'imgCroissant' },
  { url: '/images/products/cake.svg', labelKey: 'imgCake' },
  { url: '/images/products/cookie.svg', labelKey: 'imgCookie' },
  { url: '/images/products/donut.svg', labelKey: 'imgDonut' },
  { url: '/images/products/sandwich.svg', labelKey: 'imgSandwich' },
  { url: '/images/products/burger.svg', labelKey: 'imgBurger' },
  { url: '/images/products/fries.svg', labelKey: 'imgFries' },
  { url: '/images/products/pizza.svg', labelKey: 'imgPizza' },
  { url: '/images/products/salad.svg', labelKey: 'imgSalad' },
  { url: '/images/products/ice-cream.svg', labelKey: 'imgIceCream' },
];