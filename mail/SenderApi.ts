import { DambaHttp } from "../helper/DambaHttp";

export enum Subject {
  NEW_USER = "Bienvenue",
  FORGET_PASSWORD = "Réinitialisez votre mot de passe de Memploi.com",
}

export class SenderApi {
  http: DambaHttp;
  endPoint: string;

  constructor(
    axios: any,
    ep: string,
    private formData: any,
  ) {
    this.http = new DambaHttp(axios, "");
    this.endPoint = ep;
  }
}
