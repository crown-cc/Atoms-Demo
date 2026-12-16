import { Module } from "@nestjs/common";
import { ProjectController } from "./project/project.controller.js";
import { PublicationController } from "./publication/publication.controller.js";
@Module({controllers:[ProjectController,PublicationController]})
export class AppModule {}
