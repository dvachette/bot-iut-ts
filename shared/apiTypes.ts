// shared/apiTypes.ts — options sent by the web backend to the frontend.
export interface ChannelOption {
    readonly id: string;
    readonly label: string;
}

export interface RoleOption {
    readonly id: string;
    readonly name: string;
}
