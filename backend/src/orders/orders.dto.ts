import { Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class OrderItemInputDto {
  /** Menu product — required unless this is a custom (one-off) item. */
  @IsOptional()
  @IsString()
  productId?: string;

  @IsInt()
  @Min(1)
  quantity: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  optionIds?: string[];

  /** Custom item: free-text name typed by the cashier (no menu entry). */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  customName?: string;

  /** Custom item: price entered by the cashier (EGP). */
  @IsOptional()
  @IsNumber()
  @Min(0)
  customPrice?: number;
}

export class CreateOrderDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OrderItemInputDto)
  items: OrderItemInputDto[];

  @IsOptional()
  @IsNumber()
  @Min(0)
  discount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  tableNumber?: number;
}
export class SettleOrderDto {
  @IsOptional()
  @IsNumber()
  @Min(0)
  discount?: number;
}

export class AddItemsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OrderItemInputDto)
  items: OrderItemInputDto[];
}