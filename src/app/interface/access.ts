export type RecordStatus = 'A' | 'D';

export interface Role {
  _id: string;
  name: string;
  label: string;
  scopes: string[];
  s: RecordStatus;
}

export interface User {
  _id: string;
  name: string;
  mobile: string;
  email?: string;
  role: string;
  s: RecordStatus;
  createdAt: string;
}

export interface SessionUser extends Omit<User, 'role'> {
  role: Role;
}

export interface Page<T> {
  data: T[];
  total: number;
  page: number;
  totalPages: number;
}

export interface UserInput {
  name: string;
  mobile: string;
  email?: string;
  role: string;
  password: string;
}

export type RoleInput = Pick<Role, 'name' | 'label' | 'scopes'>;
