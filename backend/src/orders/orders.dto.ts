import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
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

  /** Takeaway: false = the customer pays later (tracked on the Payments-due page). */
  @IsOptional()
  @IsBoolean()
  paid?: boolean;

  /** Who owes the money — shown next to unpaid orders. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  customerName?: string;

  /** Cash handed by the customer — the system computes the change to return. */
  @IsOptional()
  @IsNumber()
  @Min(0)
  cashReceived?: number;
}
export class SettleOrderDto {
  @IsOptional()
  @IsNumber()
  @Min(0)
  discount?: number;

  /** False = settle the tab but the customer pays later (Payments-due page). */
  @IsOptional()
  @IsBoolean()
  paid?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  customerName?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  cashReceived?: number;
}

export class PayOrderDto {
  /** Cash handed by the customer when they finally pay an unpaid order. */
  @IsOptional()
  @IsNumber()
  @Min(0)
  cashReceived?: number;
}

export class AddItemsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OrderItemInputDto)
  items: OrderItemInputDto[];
}