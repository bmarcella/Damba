/* eslint-disable @typescript-eslint/no-explicit-any */

export class DambaHttp {
  token: string;
  constructor(
    private axios: any,
    token?: string,
  ) {
    this.token = token || "";
  }
  private getHeaders(secure: boolean) {
    const h = secure
      ? { authorization: `Bearer ${this.token}` }
      : {};
    console.log(h);
  }

  public async get(
    tokenEndpoint: string,
    secure: boolean = false,
  ): Promise<any> {
    const res = await this.axios.get(tokenEndpoint, {
      headers: this.getHeaders(secure),
    });
    return res.data;
  }

  public async getSec(tokenEndpoint: string): Promise<any> {
    const response = await this.axios.get(tokenEndpoint, {
      headers: { authorization: `Bearer ${this.token}` },
    });
    return response.data;
  }

  public async deleteSec(tokenEndpoint: string): Promise<any> {
    const response = await this.axios.delete(tokenEndpoint, {
      headers: { authorization: `Bearer ${this.token}` },
    });
    return response.data;
  }

  public async postSec(tokenEndpoint: string, data: any): Promise<any> {
    const response = await this.axios.post(
      tokenEndpoint,
      data,
      { headers: { authorization: `Bearer ${this.token}` } },
      data,
    );
    return response.data;
  }

  public async post(
    tokenEndpoint: string,
    data: any,
    _secure: boolean = false,
  ): Promise<any> {
    const response = await this.axios.post(tokenEndpoint, data);
    return response.data;
  }

  public async formaData(
    tokenEndpoint: string,
    data: any,
    headers: any,
  ): Promise<any> {
    const response = await this.axios.post(tokenEndpoint, data, {
      headers: { ...headers },
    });
    return response.data;
  }

  public async delete(
    tokenEndpoint: string,
    secure: boolean = false,
  ): Promise<any> {
    const response = await this.axios.delete(tokenEndpoint, {
      headers: this.getHeaders(secure),
    });
    return response.data;
  }

  public async patch(
    tokenEndpoint: string,
    data: any,
    secure: boolean = false,
  ): Promise<any> {
    const response = await this.axios.patch(
      tokenEndpoint,
      { headers: this.getHeaders(secure) },
      data,
    );
    return response.data;
  }

  public async put(
    tokenEndpoint: string,
    data: any,
    secure: boolean = false,
  ): Promise<any> {
    const response = await this.axios.put(
      tokenEndpoint,
      { headers: this.getHeaders(secure) },
      data,
    );
    return response.data;
  }
}
